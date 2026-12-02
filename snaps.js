// Copias automáticas del modo individual en ESTE móvil (IndexedDB): una al día y otra antes de combinar o bajar
// cambios de la nube. Sirven para deshacer cualquier sincronización que salga mal. Se conservan las últimas 10.
const DB = 'gastos-snaps';
const ST = 'snaps';
const KEEP = 10;

function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST, { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function run(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(ST, mode);
    const req = fn(t.objectStore(ST));
    t.oncomplete = () => { db.close(); res(req?.result); };
    t.onerror = () => { db.close(); rej(t.error); };
    t.onabort = () => { db.close(); rej(t.error); };
  });
}

const countsOf = (d) => ({ expenses: d.expenses?.length || 0, incomes: d.incomes?.length || 0, other: (d.payments?.length || 0) + (d.investments?.length || 0) + (d.contributions?.length || 0) });

/** Lista (más reciente primero) sin el contenido. */
export async function listSnaps() {
  try {
    const all = await run('readonly', (s) => s.getAll());
    return (all || []).map(({ id, at, reason, counts }) => ({ id, at, reason, counts })).sort((a, b) => b.at - a.at);
  } catch { return []; }
}

/** Guarda una copia (si no es idéntica a la última) y borra las más antiguas. Nunca lanza error. */
export async function addSnap(data, reason) {
  try {
    const json = JSON.stringify(data);
    const all = await run('readonly', (s) => s.getAll());
    const sorted = (all || []).sort((a, b) => b.at - a.at);
    if (sorted[0] && sorted[0].json === json) return null;
    const snap = { id: Date.now(), at: Date.now(), reason, counts: countsOf(data), json };
    await run('readwrite', (s) => s.put(snap));
    for (const old of sorted.slice(KEEP - 1)) await run('readwrite', (s) => s.delete(old.id));
    return snap.id;
  } catch { return null; }
}

export async function getSnap(id) {
  try { const s = await run('readonly', (st) => st.get(id)); return s ? JSON.parse(s.json) : null; } catch { return null; }
}

export async function lastSnapAt() {
  const l = await listSnaps();
  return l[0]?.at || 0;
}
