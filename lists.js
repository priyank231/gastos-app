// Listas (compra, viaje, casa…): lógica pura, sin DOM. Probada con `node --test`.
// Cada lista y cada producto es un documento suelto { id, kind: 'list' | 'item', …, updated } para que dos personas
// puedan marcar cosas a la vez sin pisarse. Borrar = marca `deleted` (así el borrado también se sincroniza).
import { uid } from './core.js';

export const MAX_NAME = 80;
export const SECTIONS = ['Fruta y verdura', 'Carne y pescado', 'Lácteos y huevos', 'Panadería', 'Despensa', 'Bebidas',
  'Congelados', 'Limpieza', 'Higiene', 'Bebé y mascotas', 'Viaje', 'Casa', 'Otros'];

const WORDS = {
  'Fruta y verdura': 'manzana pera platano plátano naranja limon limón fresa uva melon melón sandia sandía kiwi aguacate tomate lechuga cebolla ajo patata zanahoria pimiento calabacin calabacín pepino espinaca brocoli brócoli fruta verdura champiñon champiñón mango piña',
  'Carne y pescado': 'pollo carne ternera cerdo cordero pavo jamon jamón chorizo salchicha hamburguesa pescado salmon salmón atun atún merluza gamba gambas marisco bacon lomo',
  'Lácteos y huevos': 'leche yogur yogures queso mantequilla nata huevo huevos kefir kéfir',
  'Panadería': 'pan baguette barra tostadas bolleria bollería croissant magdalena galletas',
  'Despensa': 'arroz pasta macarrones espagueti harina azucar azúcar sal aceite vinagre cafe café te té cacao cereales legumbres garbanzos lentejas tomate frito conserva especias miel mermelada chocolate',
  'Bebidas': 'agua zumo refresco cola cerveza vino bebida tónica',
  'Congelados': 'congelado congelados helado pizza hielo',
  'Limpieza': 'detergente lejia lejía suavizante lavavajillas fregasuelos estropajo bayeta bolsas basura papel cocina limpiador',
  'Higiene': 'champu champú gel jabon jabón pasta dientes cepillo desodorante papel higienico higiénico compresas cuchillas crema protector solar',
  'Bebé y mascotas': 'pañal pañales toallitas pienso arena gato perro',
  'Viaje': 'pasaporte dni billete billetes maleta cargador adaptador bañador toalla gafas sol neceser tarjeta embarque',
};
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const INDEX = Object.entries(WORDS).map(([sec, w]) => [sec, w.split(' ').map(norm)]);

/** Sección probable de un producto por sus palabras (o 'Otros'). */
export function guessSection(name) {
  const words = norm(name).split(/[^a-zñ0-9]+/).filter(Boolean);
  for (const [sec, list] of INDEX) if (words.some((w) => list.includes(w) || list.includes(w.replace(/s$/, '')) || list.includes(w.replace(/es$/, '')))) return sec;
  return 'Otros';
}

export const TEMPLATES = {
  super: { name: 'Compra', emoji: '🛒', items: [] },
  viaje: { name: 'Viaje', emoji: '✈️', items: ['DNI o pasaporte', 'Cargador', 'Adaptador', 'Neceser', 'Bañador', 'Gafas de sol'] },
  casa: { name: 'Casa', emoji: '🏠', items: [] },
};

const clip = (s, n = MAX_NAME) => String(s ?? '').trim().slice(0, n);
const okId = (id) => typeof id === 'string' && id.length > 0 && id.length <= 64 && !id.includes('/');

export function newList(name, emoji = '📝', by = '', now = Date.now()) {
  return { id: uid(), kind: 'list', name: clip(name) || 'Lista', emoji: clip(emoji, 8) || '📝', by, created: now, updated: now, deleted: false };
}
export function newItem(listId, name, by = '', now = Date.now(), qty = 1) {
  const n = clip(name);
  return { id: uid(), kind: 'item', listId, name: n, qty: Math.max(1, Math.min(99, Math.round(qty) || 1)), section: guessSection(n), note: '', done: false, by, created: now, updated: now, deleted: false };
}

/** Limpia un documento que llega de fuera (nube o copia). null si no vale. */
export function normDoc(d) {
  if (!d || typeof d !== 'object' || !okId(d.id) || (d.kind !== 'list' && d.kind !== 'item')) return null;
  const base = { id: d.id, kind: d.kind, name: clip(d.name) || (d.kind === 'list' ? 'Lista' : 'Producto'), by: clip(d.by, 64),
    created: Number(d.created) || 0, updated: Number(d.updated) || 0, deleted: !!d.deleted };
  if (d.kind === 'list') return { ...base, emoji: clip(d.emoji, 8) || '📝' };
  if (!okId(d.listId)) return null;
  return { ...base, listId: d.listId, qty: Math.max(1, Math.min(99, Math.round(Number(d.qty)) || 1)),
    section: SECTIONS.includes(d.section) ? d.section : 'Otros', note: clip(d.note, 80), done: !!d.done };
}

/** Une documentos: gana la versión con `updated` más nuevo (en empate, la de texto mayor: todos los móviles eligen igual). Devuelve { docs, changed }. */
export function mergeDocs(local, incoming) {
  const map = new Map((local || []).map((d) => [d.id, d]));
  let changed = 0;
  for (const raw of incoming || []) {
    const d = normDoc(raw);
    if (!d) continue;
    const cur = map.get(d.id);
    if (!cur || d.updated > cur.updated || (d.updated === cur.updated && JSON.stringify(d) > JSON.stringify(cur))) { map.set(d.id, d); changed++; }
  }
  return { docs: [...map.values()], changed };
}

/** Cambia campos de un documento y sube su `updated` (siempre hacia delante, aunque el reloj del móvil vaya atrasado). */
export function touch(doc, fields, now = Date.now()) {
  return Object.assign(doc, fields, { updated: Math.max(now, (doc.updated || 0) + 1) });
}

export const listsOf = (docs) => docs.filter((d) => d.kind === 'list' && !d.deleted).sort((a, b) => a.created - b.created || a.id.localeCompare(b.id));
export const itemsOf = (docs, listId) => docs.filter((d) => d.kind === 'item' && !d.deleted && d.listId === listId);

/** Productos pendientes agrupados por sección (en el orden de SECTIONS) y los ya cogidos aparte. */
export function grouped(docs, listId) {
  const items = itemsOf(docs, listId).sort((a, b) => a.created - b.created || a.id.localeCompare(b.id));
  const pending = items.filter((i) => !i.done);
  const sections = SECTIONS.map((s) => ({ section: s, items: pending.filter((i) => i.section === s) })).filter((g) => g.items.length);
  return { sections, done: items.filter((i) => i.done).sort((a, b) => b.updated - a.updated) };
}

export function progress(docs, listId) {
  const items = itemsOf(docs, listId);
  return { done: items.filter((i) => i.done).length, total: items.length };
}

/** Marca como borrados los productos ya cogidos. Devuelve los documentos cambiados. */
export function clearDone(docs, listId, now = Date.now()) {
  return itemsOf(docs, listId).filter((i) => i.done).map((i) => touch(i, { deleted: true }, now));
}

/** Borra una lista y sus productos. Devuelve los documentos cambiados. */
export function removeList(docs, listId, now = Date.now()) {
  const out = docs.filter((d) => !d.deleted && (d.id === listId || (d.kind === 'item' && d.listId === listId)));
  return out.map((d) => touch(d, { deleted: true }, now));
}

/** ¿Ya hay un producto pendiente con ese nombre? (para sumar cantidad en vez de duplicar) */
export function findPending(docs, listId, name) {
  const n = norm(name);
  return itemsOf(docs, listId).find((i) => !i.done && norm(i.name) === n) || null;
}

/** Valida el almacén local { spaces: { [key]: { docs: [] , dirty: [] } } }. */
export function validateStore(obj) {
  const out = { spaces: {} };
  const sp = obj && typeof obj === 'object' && obj.spaces && typeof obj.spaces === 'object' ? obj.spaces : {};
  for (const [k, v] of Object.entries(sp)) {
    if (!/^(me|g:[^/]{1,64})$/.test(k)) continue;
    const docs = (Array.isArray(v?.docs) ? v.docs : []).map(normDoc).filter(Boolean);
    const ids = new Set(docs.map((d) => d.id));
    out.spaces[k] = { docs, dirty: (Array.isArray(v?.dirty) ? v.dirty : []).filter((id) => ids.has(id)) };
  }
  return out;
}
