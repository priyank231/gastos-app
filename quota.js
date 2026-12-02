// Protección de cuota: la nube (Firebase, plan gratuito) tiene límites diarios para TODO el proyecto
// (50.000 lecturas y 20.000 escrituras al día). Cada móvil cuenta lo que usa y se pausa antes de pasarse,
// o si Firebase avisa de que se agotó la cuota. La app sigue funcionando en local y se reanuda al día siguiente.
const LIMITS = { r: 12000, w: 5000 };           // por móvil y día; con 3-4 móviles el proyecto sigue muy por debajo del límite gratuito
const PREFIX = 'gastos.quota.';
const today = () => new Date().toISOString().slice(0, 10);

function read() {
  try { return JSON.parse(localStorage.getItem(PREFIX + today())) || { r: 0, w: 0, p: 0 }; } catch { return { r: 0, w: 0, p: 0 }; }
}
function write(o) { try { localStorage.setItem(PREFIX + today(), JSON.stringify(o)); } catch { /* opcional */ } }

// limpia los contadores de días anteriores
try {
  for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX) && k !== PREFIX + today()) localStorage.removeItem(k);
} catch { /* opcional */ }

export const usage = () => read();
export const limits = () => ({ ...LIMITS });
export function addRead(n = 1) { const o = read(); o.r += n; write(o); }
export function addWrite(n = 1) { const o = read(); o.w += n; write(o); }

export function blocked() {
  const o = read();
  return !!o.p || o.r >= LIMITS.r || o.w >= LIMITS.w;
}
/** Marca el día como pausado (Firebase dijo que se agotó la cuota) y avisa a la interfaz. */
export function pauseToday() {
  const o = read(); o.p = 1; write(o);
  try { window.dispatchEvent(new Event('gastos:status')); } catch { /* opcional */ }
}
/** Lanza un error reconocible si hoy ya no se puede usar la nube. Se llama antes de cada operación. */
export function guard() {
  if (blocked()) { const e = new Error('Sincronización en pausa por hoy'); e.code = 'quota-paused'; throw e; }
}
/** Estado a mostrar tras un error: 'paused' si es de cuota, 'error' si es otra cosa (red, permisos…). */
export function statusFor(err) {
  if (err?.code === 'resource-exhausted') pauseToday();
  return err?.code === 'quota-paused' || err?.code === 'resource-exhausted' || blocked() ? 'paused' : 'error';
}
