// Utilidades de interfaz comunes a los modos Individual y Compartido.
import { eur } from './core.js';

export const $ = (s, r = document) => r.querySelector(s);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const dec = (n) => String(n).replace('.', ',');
export const APP_VERSION = '37.1';
export const icon = (name, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

const norm = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Icono y color por categoría o comercio conocido (por palabras clave). El resto usa la inicial.
const LOOKS = [
  [/super|aliment|mercadona|carrefour|lidl|\bdia\b|alcampo|eroski|consum|compra/, '🛒', 145],
  [/comida fuera|restaur|cafe|bar\b|pizza|burger|kebab|sushi|glovo/, '🍽️', 22],
  [/vivienda|alquiler|hipoteca|casa|hogar|comunidad/, '🏠', 210],
  [/suministro|luz|agua|gas\b|internet|telefon|movil|fibra/, '💡', 48],
  [/transporte|coche|gasolin|combustible|metro|bus|tren|taxi|parking|peaje/, '🚗', 200],
  [/seguro|impuesto|hacienda|tasa/, '🧾', 262],
  [/personal|ropa|zara|peluquer|belleza|gimnasio|gym/, '👕', 320],
  [/ocio|cine|teatro|concierto|juego|streaming|netflix|spotify/, '🎉', 285],
  [/salud|farmacia|medic|dentista|clinica|optica/, '💊', 350],
  [/viaje|hotel|vuelo|vueling|ryanair|booking|airbnb|vacacion/, '✈️', 190],
  [/ahorro|inversion|invers|hucha|objetivo/, '📈', 160],
  [/ingreso|nomina|sueldo/, '💶', 135],
  [/otros|varios|general/, '📦', 30],
];
/** { emoji, hue } si la categoría/comercio es conocido; si no, solo el tono. */
export function catLook(name) {
  const n = norm(name);
  for (const [re, emoji, hue] of LOOKS) if (re.test(n)) return { emoji, hue };
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return { emoji: '', hue: h };
}
export const hueOf = (name) => catLook(name).hue;

/** Icono de color (categorías conocidas) o círculo con la inicial (personas y resto). */
export function avatar(name, size = 0, plain = false) {
  const { emoji, hue } = plain ? { emoji: '', hue: catLook(name).hue } : catLook(name);
  const letter = (String(name).trim()[0] || '?');
  const big = size ? `;width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px;border-radius:${Math.round(size * 0.3)}px` : '';
  if (emoji) {
    const em = size ? `;font-size:${Math.round(size * 0.5)}px` : '';
    return `<span class="avatar emo" style="background:hsl(${hue} 70% 92%);--h:${hue}${big}${em}" aria-hidden="true">${emoji}</span>`;
  }
  return `<span class="avatar" style="background:hsl(${hue} 52% 46%)${big}" aria-hidden="true">${esc(letter)}</span>`;
}

/** Título de tarjeta con una nota oculta tras un icono (i). Se despliega al tocar el icono. */
export const h2 = (title, note = '', style = '') =>
  `<h2${style ? ` style="${style}"` : ''}>${title}${note ? ' <button type="button" class="info" aria-expanded="false" aria-label="Más información">i</button>' : ''}</h2>`
  + (note ? `<p class="infotext" role="note" hidden>${note}</p>` : '');

document.addEventListener('click', (e) => {
  const b = e.target.closest('.info');
  if (!b) return;
  const note = b.closest('h2')?.nextElementSibling;
  if (!note?.classList.contains('infotext')) return;
  note.hidden = !note.hidden;
  b.setAttribute('aria-expanded', String(!note.hidden));
});

/** Borra la caché de la app y recarga (los datos del usuario NO se tocan: viven en localStorage/IndexedDB). */
export async function updateApp() {
  try {
    const regs = await navigator.serviceWorker?.getRegistrations?.() || [];
    await Promise.all(regs.map((r) => r.unregister()));
    await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  } catch { /* se recarga igualmente */ }
  location.reload();
}

export function banner(msg) {
  const b = $('#banner');
  b.textContent = msg;
  b.hidden = false;
}

let toastTimer;
export function toast(msg, actionLabel, fn, ms = 6000) {
  const t = $('#toast');
  t.replaceChildren(document.createTextNode(msg));
  if (actionLabel) {
    const b = document.createElement('button');
    b.textContent = actionLabel;
    b.onclick = () => { fn(); t.hidden = true; };
    t.append(b);
  }
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms);
}

function downloadBlob(name, blob) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Entrega un archivo: abre el menú Compartir del móvil (WhatsApp, Archivos, correo...) si existe;
 * si no, lo descarga. Devuelve 'shared' | 'downloaded' | 'cancelled'.
 */
export async function deliver(name, text, type) {
  const blob = text instanceof Blob ? text : new Blob([text], { type: `${type};charset=utf-8` });
  try {
    const file = new File([blob], name, { type });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    }
  } catch (e) {
    if (e?.name === 'AbortError') return 'cancelled';     // el usuario cerró el menú
    // cualquier otro fallo (permiso, gesto caducado): se descarga
  }
  downloadBlob(name, blob);
  return 'downloaded';
}

/** Copia texto al portapapeles (alternativa al menú Compartir). */
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.append(ta); ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* sin permiso */ }
    ta.remove();
    return ok;
  }
}

// ---------- lectura de tickets (OCR bajo demanda) ----------
const AUTO_KEY = 'gastos.autoread';
export const autoReadOn = () => { try { return localStorage.getItem(AUTO_KEY) !== '0'; } catch { return true; } };
export const setAutoRead = (on) => { try { localStorage.setItem(AUTO_KEY, on ? '1' : '0'); } catch { /* opcional */ } };

/** Muestra el estado de la lectura en el elemento `el` (clase: busy | ok | warn). */
export function setScanStatus(el, text, kind = '') {
  el.hidden = !text;
  el.textContent = text || '';
  el.className = `scan-status ${kind}`.trim();
  if (text && (kind === 'ok' || kind === 'warn') && window.__lastOcr) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'link'; b.textContent = 'Ver texto leído';
    b.onclick = showOcrText;
    el.append(' ', b);
  }
}

/** Muestra el texto crudo que leyó el OCR (para entender por qué falla un ticket). */
function showOcrText() {
  const d = document.createElement('dialog');
  d.className = 'sheet';
  d.innerHTML = '<div class="grab"></div><h2>Texto leído del ticket</h2><p class="small mut">Es lo que ve la app antes de interpretarlo. Si falla un ticket, copia esto.</p><textarea readonly rows="12"></textarea><div class="row"><button type="button" class="btn" data-copy>Copiar</button><button type="button" class="btn primary" data-close>Cerrar</button></div>';
  d.querySelector('textarea').value = window.__lastOcr || '';
  d.querySelector('[data-close]').onclick = () => { d.close(); d.remove(); };
  d.querySelector('[data-copy]').onclick = async () => { try { await navigator.clipboard.writeText(window.__lastOcr || ''); toast('Copiado'); } catch { d.querySelector('textarea').select(); } };
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.showModal();
}

/** Lee la foto y devuelve el resultado interpretado. Lanza Error si no se puede leer. */
export async function scanTicket(file, { categories, el }) {
  setScanStatus(el, 'Leyendo el ticket…', 'busy');
  const { readTicket } = await import('./ocr.js');
  const r = await readTicket(file, { categories, onStatus: (txt, pct) => setScanStatus(el, pct == null ? txt : `${txt} ${pct} %`, 'busy') });
  window.__lastOcr = r.text;
  return r.parsed;
}

/** Texto para el usuario con lo que se ha leído (siempre pide revisar). */
export function describeScan(p) {
  if (p.empty) return { text: 'No se pudo leer el ticket. Rellénalo a mano.', kind: 'warn' };
  const bits = [];
  if (p.amount != null) bits.push(`importe ${eur(p.amount)}${p.amountSure ? '' : ' (dudoso)'}`);
  if (p.place) bits.push(`local ${p.place}`);
  if (p.date) bits.push(`fecha ${p.date.split('-').reverse().join('/')}`);
  return { text: `Leído: ${bits.join(', ')}. Revisa los datos antes de guardar.`, kind: p.amount != null && p.amountSure ? 'ok' : 'warn' };
}

/** Confirmación en hoja inferior (en lugar del cuadro del navegador). Devuelve una promesa con true/false. */
export function confirmSheet({ title, text, ok = 'Aceptar', danger = false }) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'sheet';
    d.innerHTML = `<div class="grab" aria-hidden="true"></div><h2>${esc(title)}</h2><p class="mut" style="margin:6px 0 0">${esc(text)}</p>
      <div class="row"><button type="button" class="btn" data-no>Cancelar</button><button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(ok)}</button></div>`;
    const done = (v) => { d.close(); d.remove(); resolve(v); };
    d.querySelector('[data-no]').onclick = () => done(false);
    d.querySelector('[data-ok]').onclick = () => done(true);
    d.addEventListener('cancel', (e) => { e.preventDefault(); done(false); });
    document.body.append(d);
    d.showModal();
  });
}

/** Carga SheetJS (Excel) solo cuando hace falta. */
export function loadSheetJS() {
  if (window.XLSX) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    s.onload = res; s.onerror = () => rej(new Error('No se pudo cargar el generador de Excel (necesita conexión la primera vez)'));
    document.head.append(s);
  });
}
