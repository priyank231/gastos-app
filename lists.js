// Listas (compra, viaje, casa…): lógica pura, sin DOM. Probada con `node --test`.
// Cada lista y cada producto es un documento suelto { id, kind: 'list' | 'item', …, updated } para que dos personas
// puedan marcar cosas a la vez sin pisarse. Borrar = marca `deleted` (así el borrado también se sincroniza).
import { uid } from './core.js';

export const MAX_NAME = 80;
export const SECTIONS = ['Fruta y verdura', 'Carne y pescado', 'Lácteos y huevos', 'Panadería', 'Despensa', 'Bebidas',
  'Congelados', 'Limpieza', 'Higiene', 'Bebé y mascotas', 'Documentos', 'Ropa', 'Calzado', 'Electrónica', 'Medicinas', 'Viaje', 'Casa', 'Otros'];
const TRIP = ['Documentos', 'Ropa', 'Calzado', 'Higiene', 'Electrónica', 'Medicinas', 'Viaje'];
/** Emoji y tono de color de cada sección (para la pantalla de la lista). */
export const SECTION_META = {
  'Fruta y verdura': ['🥬', 135], 'Carne y pescado': ['🥩', 5], 'Lácteos y huevos': ['🥛', 45], 'Panadería': ['🥖', 30],
  'Despensa': ['🫙', 25], 'Bebidas': ['🥤', 195], 'Congelados': ['🧊', 200], 'Limpieza': ['🧽', 175], 'Higiene': ['🧴', 290],
  'Bebé y mascotas': ['🍼', 330], 'Documentos': ['🪪', 220], 'Ropa': ['👕', 250], 'Calzado': ['👟', 20], 'Electrónica': ['🔌', 210],
  'Medicinas': ['💊', 350], 'Viaje': ['🧳', 265], 'Casa': ['🏠', 95], 'Otros': ['📦', 230],
};

const WORDS = {
  'Fruta y verdura': 'manzana pera platano plátano naranja limon limón fresa uva melon melón sandia sandía kiwi aguacate tomate lechuga cebolla ajo patata zanahoria pimiento calabacin calabacín pepino espinaca brocoli brócoli fruta verdura champiñon champiñón mango piña',
  'Carne y pescado': 'pollo carne ternera cerdo cordero pavo jamon jamón chorizo salchicha hamburguesa pescado salmon salmón atun atún merluza gamba gambas marisco bacon lomo',
  'Lácteos y huevos': 'leche yogur yogures queso mantequilla nata huevo huevos kefir kéfir',
  'Panadería': 'pan baguette barra tostadas bolleria bollería croissant magdalena galletas',
  'Despensa': 'arroz pasta macarrones espagueti harina azucar azúcar sal aceite vinagre cafe café te té cacao cereales legumbres garbanzos lentejas tomate frito conserva especias miel mermelada chocolate',
  'Bebidas': 'agua zumo refresco cola cerveza vino bebida tónica',
  'Congelados': 'congelado congelados helado pizza hielo',
  'Limpieza': 'detergente lejia lejía suavizante lavavajillas fregasuelos estropajo bayeta bolsas basura limpiador',
  'Higiene': 'champu champú gel jabon jabón dientes dental cepillo desodorante higienico higiénico compresas tampones cuchillas maquinilla crema hidratante protector solar perfume colonia maquillaje desmaquillante peine cepillo laca gomina colutorio hilo bastoncillos',
  'Bebé y mascotas': 'pañal pañales toallitas biberon biberón chupete pienso arena gato perro',
  'Documentos': 'dni pasaporte billete billetes embarque visado esta carnet permiso seguro reserva reservas tarjeta tarjetas sanitaria documentos papeles entradas',
  'Ropa': 'ropa jersey camisa camisas camiseta camisetas pantalon pantalón pantalones vaquero vaqueros calcetin calcetín calcetines calzoncillo calzoncillos bragas sujetador chaqueta abrigo cazadora parka chaleco sudadera pijama falda vestido bufanda guantes gorro gorra cinturon cinturón corbata traje mallas leggings termica térmica termicas térmicas polo chandal chándal shorts bermudas bañador bikini americana blusa top interior',
  'Calzado': 'zapatos zapato zapatillas zapatilla botas bota sandalias chanclas mocasines tacones deportivas',
  'Electrónica': 'cargador cargadores adaptador adaptadores movil móvil reloj auriculares cascos portatil portátil tablet ipad powerbank bateria batería cable cables camara cámara enchufe ladron ladrón kindle ordenador',
  'Medicinas': 'medicina medicinas medicamento medicamentos pastillas paracetamol ibuprofeno tiritas botiquin botiquín termometro termómetro antihistaminico antihistamínico vitaminas',
  'Viaje': 'maleta maletas mochila neceser toalla gafas almohada candado paraguas',
  'Casa': 'bombilla bombillas pilas tornillos pintura enchufes velas',
};
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const INDEX = Object.entries(WORDS).map(([sec, w]) => [sec, w.split(' ').map(norm)]);

/** Sección probable de un producto por sus palabras (o 'Otros'). */
export function guessSection(name) {
  // gana la primera palabra que se reconoce: «Jersey crema» es ropa, «Crema hidratante» es higiene
  const words = norm(name).split(/[^a-zñ0-9]+/).filter(Boolean);
  for (const w of words) {
    const forms = [w, w.replace(/s$/, ''), w.replace(/es$/, '')];
    for (const [sec, list] of INDEX) if (forms.some((f) => list.includes(f))) return sec;
  }
  return 'Otros';
}

export const TEMPLATES = {
  super: { name: 'Compra', emoji: '🛒', items: [] },
  viaje: { name: 'Viaje', emoji: '✈️', items: ['DNI o pasaporte', 'Cargador', 'Adaptador', 'Neceser', 'Bañador', 'Gafas de sol'] },
  casa: { name: 'Casa', emoji: '🏠', items: [] },
};

const clip = (s, n = MAX_NAME) => String(s ?? '').trim().slice(0, n);
const okId = (id) => typeof id === 'string' && id.length > 0 && id.length <= 64 && !id.includes('/');

export function newList(name, emoji = '📝', by = '', now = Date.now(), date = '', end = '') {
  return { id: uid(), kind: 'list', name: clip(name) || 'Lista', emoji: clip(emoji, 8) || '📝', ...fixDates(date, end), by, created: now, updated: now, deleted: false };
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
  if (d.kind === 'list') return { ...base, emoji: clip(d.emoji, 8) || '📝', ...fixDates(d.date, d.end) };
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
  const sec = (i) => guessSection(i.name);   // siempre por el nombre: las mejoras del diccionario arreglan listas antiguas
  const trip = pending.filter((i) => TRIP.includes(sec(i))).length > pending.length / 3;   // maleta: documentos y ropa primero
  const sections = (trip ? [...TRIP, ...SECTIONS.filter((x) => !TRIP.includes(x))] : SECTIONS).map((s) => ({ section: s, items: pending.filter((i) => sec(i) === s) })).filter((g) => g.items.length);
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

// ---------- Fechas de las listas (día de la compra, ida y vuelta del viaje) ----------
// date = 'AAAA-MM-DD' o '' (sin fecha). end = último día ('' si es un solo día). Siempre en hora local.
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const okIso = (s) => typeof s === 'string' && ISO.test(s) && isoDay(fromIso(s)) === s;   // rechaza 31 de febrero

/** Normaliza fechas: sin `date` no hay `end`; `end` anterior o igual a `date` se quita. */
export function fixDates(date, end) {
  const d = okIso(date) ? date : '';
  const e = d && okIso(end) && end > d ? end : '';
  return { date: d, end: e };
}

const p2 = (n) => String(n).padStart(2, '0');
/** Date -> 'AAAA-MM-DD' (hora local). */
export const isoDay = (dt = new Date()) => `${dt.getFullYear()}-${p2(dt.getMonth() + 1)}-${p2(dt.getDate())}`;
export const fromIso = (s) => new Date(`${s}T12:00:00`);
export const addDays = (s, n) => { const d = fromIso(s); d.setDate(d.getDate() + n); return isoDay(d); };
/** Lunes de la semana de ese día. */
export const weekStart = (s) => addDays(s, -((fromIso(s).getDay() + 6) % 7));
/** Días entre dos fechas (b − a). */
export const daysBetween = (a, b) => Math.round((fromIso(b) - fromIso(a)) / 864e5);

/** ¿La lista ocupa ese día? */
export const onDay = (l, day) => !!l.date && l.date <= day && day <= (l.end || l.date);

const WD = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const shortDay = (s) => { const d = fromIso(s); return `${WD[d.getDay()]} ${d.getDate()}`; };

/** Texto corto de las fechas: «Sáb 12 dic» o «11–14 dic» (o «30 dic – 2 ene»). */
export function dateLabel(l) {
  if (!l.date) return '';
  const a = fromIso(l.date);
  if (!l.end) return `${WD[a.getDay()]} ${a.getDate()} ${MO[a.getMonth()]}`;
  const b = fromIso(l.end);
  return a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${MO[b.getMonth()]}` : `${a.getDate()} ${MO[a.getMonth()]} – ${b.getDate()} ${MO[b.getMonth()]}`;
}

/** Estado respecto a hoy: { when: 'none'|'soon'|'today'|'now'|'past', text, days }. */
export function whenOf(l, today) {
  if (!l.date) return { when: 'none', text: '', days: null };
  const last = l.end || l.date;
  if (last < today) return { when: 'past', text: 'Pasada', days: daysBetween(today, last) };
  if (l.date <= today) return l.end ? { when: 'now', text: l.date === today ? 'Empieza hoy' : 'En curso', days: 0 } : { when: 'today', text: 'Hoy', days: 0 };
  const n = daysBetween(today, l.date);
  return { when: 'soon', text: n === 1 ? 'Mañana' : `Faltan ${n} días`, days: n };
}

/** Reparte listas: próximas (por fecha), sin fecha y pasadas (la más reciente primero). */
export function plan(lists, today) {
  const dated = lists.filter((l) => l.date);
  return {
    upcoming: dated.filter((l) => (l.end || l.date) >= today).sort((a, b) => a.date.localeCompare(b.date) || a.created - b.created),
    undated: lists.filter((l) => !l.date),
    past: dated.filter((l) => (l.end || l.date) < today).sort((a, b) => (b.end || b.date).localeCompare(a.end || a.date)),
  };
}

/** Celdas del mes (empieza en lunes, 6 semanas): [{ day, inMonth }]. */
export function monthGrid(y, m) {
  const first = isoDay(new Date(y, m, 1, 12));
  const start = weekStart(first);
  return Array.from({ length: 42 }, (_, i) => { const day = addDays(start, i); return { day, inMonth: fromIso(day).getMonth() === m }; });
}

/**
 * Convierte una nota pegada en productos: una línea = un producto (o «a, b, c» en una sola línea).
 * Quita viñetas (-, •, *, 1., 1), casillas ([ ], ☐) y marca como cogido lo que viene con [x], ✓, ✔ o ✅.
 * Devuelve [{ text, done }] (text conserva la cantidad: «2 leche», «pan x3»).
 */
export function parseBulk(raw) {
  let lines = String(raw || '').replace(/\r/g, '').split(/\n+/);
  if (lines.filter((l) => l.trim()).length === 1 && /[,;]/.test(lines.join(''))) lines = lines.join('').split(/[,;]/);
  const out = [];
  for (let l of lines) {
    l = l.trim();
    let done = false;
    if (/^(\[[xX✓]\]|[✓✔✅☑])\s*/.test(l)) done = true;
    l = l.replace(/^(\[[ xX✓]?\]|[☐☑✓✔✅]|[-–—•·*+▪◦>]|\d{1,2}[.)](?=\s))\s*/u, '').replace(/^(\[[ xX✓]?\]|[☐☑✓✔✅])\s*/u, '').trim();
    if (/\s(✓|✔|✅)$/.test(l)) { done = true; l = l.replace(/\s(✓|✔|✅)$/, '').trim(); }
    if (l && !/^#/.test(l) && !/:$/.test(l)) out.push({ text: l.slice(0, MAX_NAME), done });   // «Compra:» es un título
  }
  return out.slice(0, 200);
}

/** Título de una nota pegada («Compra:» o «# Viaje») para nombrar la lista. '' si no hay. */
export function bulkTitle(raw) {
  const first = String(raw || '').split(/\n/).map((l) => l.trim()).find(Boolean) || '';
  const m = /^#+\s*(.+)$/.exec(first) || /^(.+):$/.exec(first);
  return m ? m[1].trim().slice(0, MAX_NAME) : '';
}
