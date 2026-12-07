// Listas: estado local, sincronización y pantallas (tarjeta del inicio, pestaña Listas y detalle de una lista).
// Espacios: 'me' (mis listas; en la nube de mi cuenta si tengo) y 'g:<grupo>' (compartidas con un grupo).
import { newList, newItem, mergeDocs, touch, listsOf, grouped, progress, clearDone, removeList, findPending, validateStore, TEMPLATES, SECTION_META, itemsOf,
  fixDates, parseBulk, bulkTitle, isoDay, addDays, weekStart, fromIso, onDay, dateLabel, whenOf, plan, monthGrid, shortDay } from './lists.js';
import { pushDocs, listenDocs } from './lists-sync.js';
import { groupLabel } from './shared.js';
import { $, esc, toast, confirmSheet, icon, hueOf } from './ui.js';

const KEY = 'gastos.lists', PICK = 'gastos.lists.pick';
let store = load();
let H = { getUid: () => '', getGroups: () => [], render: () => {} };
let filter = 'all', query = '';
let selDay = '', calOpen = false, calMonth = null, weekAt = '';   // calendario de la pestaña Listas
const subs = new Map();            // espacio -> función para dejar de escuchar
const status = new Map();          // espacio -> 'ok' | 'cache' | 'error' | 'paused'
let openKey = null;                // lista abierta: { space, id }
let flushT = 0;

function load() { try { return validateStore(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { return validateStore({}); } }
function persist() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { toast('No se pudo guardar la lista en este móvil'); } }
const space = (k) => (store.spaces[k] ||= { docs: [], dirty: [] });
const docsOf = (k) => space(k).docs;

/** Espacios visibles: los míos y uno por grupo compartido. */
function spaces() {
  const out = [{ key: 'me', label: 'Solo tú', group: null }];
  for (const g of H.getGroups()) if (g.groupId && g.meId) out.push({ key: `g:${g.groupId}`, label: groupLabel(g), group: g });
  return out;
}
const spaceInfo = (k) => spaces().find((s) => s.key === k) || { key: k, label: 'Grupo', group: null };
const myId = (k) => (k === 'me' ? 'me' : spaceInfo(k).group?.meId || '');
const nameOfBy = (k, by) => (k === 'me' ? '' : spaceInfo(k).group?.members?.find((m) => m.id === by)?.name || '');

// ---------- sincronización ----------
export function init(h) { H = { ...H, ...h }; ensureSync(); }

/** Arranca/para las escuchas según la cuenta y los grupos. Se puede llamar a menudo. */
export function ensureSync() {
  const uid = H.getUid();
  const want = new Set();
  if (uid) { want.add('me'); for (const s of spaces()) if (s.group) want.add(s.key); }
  for (const [k, stop] of subs) if (!want.has(k)) { try { stop?.(); } catch { /* nada */ } subs.delete(k); status.delete(k); }
  for (const k of want) {
    if (subs.has(k)) continue;
    subs.set(k, null);
    listenDocs(k, uid, {
      onDocs: (rows) => {
        const r = mergeDocs(docsOf(k), rows);
        if (r.changed) { space(k).docs = r.docs; persist(); refresh(); }
      },
      onStatus: (st) => { status.set(k, st); dispatchEvent(new Event('gastos:status')); },
    }).then((stop) => { if (subs.has(k)) subs.set(k, stop); else stop(); })
      .catch(() => { status.set(k, 'error'); subs.delete(k); dispatchEvent(new Event('gastos:status')); });
  }
  scheduleFlush();
}
/** Estado para el LED: null si no hay nada en la nube. */
export function syncStatus() {
  if (!status.size) return null;
  const v = [...status.values()];
  if (v.includes('error')) return 'error';
  if (v.includes('paused')) return 'paused';
  return v.every((x) => x === 'ok') ? 'ok' : 'sync';
}

function changed(k, docs) {
  const sp = space(k);
  for (const d of docs) if (!sp.dirty.includes(d.id)) sp.dirty.push(d.id);
  persist(); refresh(); scheduleFlush();
}
function scheduleFlush() { clearTimeout(flushT); flushT = setTimeout(flush, 400); }
async function flush() {
  const uid = H.getUid();
  if (!uid) return;
  for (const [k, sp] of Object.entries(store.spaces)) {
    if (!sp.dirty.length || (k !== 'me' && !spaces().some((s) => s.key === k))) continue;
    const docs = sp.docs.filter((d) => sp.dirty.includes(d.id));
    try {
      const done = await pushDocs(k, uid, docs);
      sp.dirty = sp.dirty.filter((id) => !done.includes(id));
      persist();
    } catch (err) { status.set(k, err?.code === 'quota-paused' ? 'paused' : 'error'); dispatchEvent(new Event('gastos:status')); }
  }
}
addEventListener('online', scheduleFlush);

// ---------- acciones ----------
function addList(k, tpl = 'super', name = '', date = '', end = '') {
  const t = TEMPLATES[tpl] || { name: 'Lista', emoji: '📝', items: [] };
  const l = newList(name || t.name, t.emoji, myId(k), Date.now(), date, end);
  const items = t.items.map((n, i) => newItem(l.id, n, myId(k), l.created + i + 1));
  space(k).docs.push(l, ...items);
  setPick(k, l.id);
  changed(k, [l, ...items]);
  return l;
}
/** Prepara un producto a partir del texto («2 leche», «pan x3»). Devuelve el documento creado o sumado (sin guardar). */
function prepItem(k, listId, text, done = false, now = Date.now()) {
  const name = String(text || '').trim();
  if (!name) return null;
  const m = /^(\d{1,2})\s*[x×]?\s+(.+)$/i.exec(name) || /^(.+?)\s*[x×]\s*(\d{1,2})$/i.exec(name);
  const [qty, nm] = m ? (/^\d/.test(m[1]) ? [Number(m[1]), m[2]] : [Number(m[2]), m[1]]) : [1, name];
  const docs = docsOf(k), same = !done && findPending(docs, listId, nm);
  if (same) return touch(same, { qty: Math.min(99, same.qty + qty) }, now);
  const it = newItem(listId, nm, myId(k), now, qty);
  if (done) it.done = true;
  docs.push(it);
  return it;
}
function addItem(k, listId, text) { const d = prepItem(k, listId, text); if (d) changed(k, [d]); }
/** Añade muchos productos de una nota pegada. Devuelve cuántos. */
function addMany(k, listId, raw) {
  const rows = parseBulk(raw), t0 = Date.now(), out = [];
  rows.forEach((r, i) => { const d = prepItem(k, listId, r.text, r.done, t0 + i); if (d && !out.includes(d)) out.push(d); });
  if (out.length) { changed(k, out); toast(`${rows.length} producto${rows.length === 1 ? '' : 's'} añadido${rows.length === 1 ? '' : 's'}`); }
  return rows.length;
}
/** Hoja para pegar una nota en una lista que ya existe. */
function pasteSheet(k, listId) {
  const l = findDoc(k, listId);
  const m = document.createElement('dialog');
  m.className = 'sheet lmenu lnew';
  m.innerHTML = `<form method="dialog"><div class="grab" aria-hidden="true"></div><h2>📋 Pegar lista</h2>
    <p class="small mut" style="margin:-6px 0 2px">Pega tu nota: un producto por línea (o separados por comas). Se quitan guiones y casillas.</p>
    <textarea name="b" class="ln-bulk" rows="8" placeholder="- 2 leche&#10;- Pan&#10;- Huevos x6&#10;- Tomates"></textarea>
    <button class="btn primary ln-go" value="ok" disabled>Añadir a ${esc(l?.name || 'la lista')}</button>
    <button type="button" class="btn ghost ln-no">Cancelar</button></form>`;
  bulkCount(m, l?.name || 'la lista');
  m.querySelector('.ln-no').onclick = () => m.close('');
  m.addEventListener('close', () => { if (m.returnValue === 'ok') addMany(k, listId, m.querySelector('textarea').value); m.remove(); });
  document.body.append(m); m.showModal(); m.querySelector('textarea').focus();
}
/** Botón con el número de productos que se van a añadir, al escribir o pegar. */
function bulkCount(root, target, verb = 'Añadir') {
  const ta = root.querySelector('textarea'), go = root.querySelector('.ln-go');
  const upd = () => { const n = parseBulk(ta.value).length; if (target) { go.disabled = !n; go.textContent = n ? `${verb} ${n} producto${n === 1 ? '' : 's'}` : `${verb} a ${target}`; } };
  ta.addEventListener('input', upd); upd();
}
const findDoc = (k, id) => docsOf(k).find((d) => d.id === id);
function toggle(k, id) { const d = findDoc(k, id); if (d) { touch(d, { done: !d.done }); changed(k, [d]); } }
function step(k, id, by) {
  const d = findDoc(k, id);
  if (!d) return;
  if (d.qty + by < 1) {
    touch(d, { deleted: true }); changed(k, [d]);
    toast(`«${d.name}» quitado`, 'Deshacer', () => { touch(d, { deleted: false }); changed(k, [d]); });
    return;
  }
  touch(d, { qty: Math.min(99, d.qty + by) }); changed(k, [d]);
}

// ---------- selección del inicio ----------
function getPick() { try { const [k, id] = (localStorage.getItem(PICK) || '').split('|'); return { k, id }; } catch { return {}; } }
function setPick(k, id) { try { localStorage.setItem(PICK, `${k}|${id}`); } catch { /* opcional */ } }
function allLists() {
  return spaces().flatMap((s) => listsOf(docsOf(s.key)).map((l) => ({ ...l, space: s.key, info: s })));
}

// ---------- vistas ----------
const who = (k, by) => {
  const n = nameOfBy(k, by);
  return n ? `<span class="who" style="background:hsl(${hueOf(n)} 55% 48%)" title="Añadido por ${esc(n)}">${esc(n[0])}</span>` : '';
};
const people = (info) => (info.group ? `<span class="avs">${info.group.members.slice(0, 4).map((m) => `<span class="av" style="background:hsl(${hueOf(m.name)} 55% 48%)">${esc(m.name[0] || '?')}</span>`).join('')}</span>` : '');
const ref = (k, id) => `${esc(k)}|${esc(id)}`;
const tplPills = (k = '') => `<div class="tpls">${Object.entries(TEMPLATES).map(([t, v]) => `<button type="button" class="pill" data-l-new="${t}"${k ? ` data-l-space="${esc(k)}"` : ''}>${v.emoji} ${esc(v.name)}</button>`).join('')}<button type="button" class="pill" data-l-new="blank"${k ? ` data-l-space="${esc(k)}"` : ''}>＋ Otra</button><button type="button" class="pill" data-l-new="nota"${k ? ` data-l-space="${esc(k)}"` : ''}>📋 Desde una nota</button></div>`;

/** Tarjeta «Mis listas» del inicio. */
export function homeCard() {
  const pl = plan(allLists(), isoDay());
  const lists = [...pl.upcoming, ...pl.undated, ...pl.past];
  if (!lists.length) {
    return `<section class="card lhome"><div class="lh-head"><span class="lh-ic">${icon('list')}</span><h2>Mis listas</h2></div>
      <p class="small mut" style="margin:2px 0 10px">La compra, la maleta del viaje, cosas de casa… Compártelas con tu grupo.</p>${tplPills()}</section>`;
  }
  let { k, id } = getPick();
  const cur = lists.find((l) => l.space === k && l.id === id) || lists[0];
  const g = grouped(docsOf(cur.space), cur.id);
  const pending = g.sections.flatMap((s) => s.items);
  const tabs = lists.map((l) => {
    const n = progress(docsOf(l.space), l.id);
    const w = whenOf(l, isoDay());
    const wt = w.when === 'soon' && w.days > 1 ? shortDay(l.date) : w.text;
    return `<button type="button" class="ltab${l === cur ? ' on' : ''}" data-l-pick="${ref(l.space, l.id)}">${esc(l.emoji)} ${esc(l.name)}${wt && w.when !== 'past' ? `<small>${esc(wt)}</small>` : ''}<b>${n.total - n.done}</b></button>`;
  }).join('');
  const rows = pending.slice(0, 5).map((i) => `<div class="li-row"><button type="button" class="cbx" data-l-toggle="${ref(cur.space, i.id)}" aria-label="Marcar ${esc(i.name)}"></button><span class="n">${esc(i.name)}</span>${i.qty > 1 ? `<span class="q">×${i.qty}</span>` : ''}${who(cur.space, i.by)}</div>`).join('');
  const more = pending.length > 5 ? `<button type="button" class="link small" data-l-open="${ref(cur.space, cur.id)}">Ver ${pending.length - 5} más</button>` : '';
  return `<section class="card lhome">
    <div class="lh-head"><span class="lh-ic">${icon('list')}</span><h2>Mis listas</h2>${people(cur.info)}<button type="button" class="link" data-l-open="${ref(cur.space, cur.id)}">Abrir</button></div>
    <div class="ltabs" role="tablist">${tabs}</div>
    ${rows || `<p class="small mut" style="margin:8px 0 2px">${g.done.length ? 'Todo cogido ✓' : 'Lista vacía: añade lo que necesitas.'}</p>`}${more}
    <form class="li-add" data-l-add="${ref(cur.space, cur.id)}"><span>+</span><input name="t" placeholder="Añadir a ${esc(cur.name)}" maxlength="80" autocomplete="off" enterkeyhint="done"></form></section>`;
}

/** Pestaña Listas: calendario arriba (semana o mes) y las listas por fecha. */
const WDS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const MONTHS_ES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const longDay = (s) => fromIso(s).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
function dots(lists, day) {
  const on = lists.filter((l) => onDay(l, day));
  return `<span class="cd-dots">${on.slice(0, 3).map((l) => `<i class="${l.space === 'me' ? '' : 'sh'}"></i>`).join('')}</span>`;
}
function calendar(lists, today) {
  const sel = selDay || today;
  if (!calMonth) { const d = fromIso(sel); calMonth = { y: d.getFullYear(), m: d.getMonth() }; }
  const cell = (day, cls = '') => `<button type="button" class="cd${cls}${day === today ? ' today' : ''}${day === selDay ? ' sel' : ''}${lists.some((l) => onDay(l, day)) ? ' has' : ''}" data-l-day="${day}" aria-label="${esc(longDay(day))}" aria-pressed="${day === selDay}">`;
  const pill = `<button type="button" class="cal-pill" data-l-cal aria-expanded="${calOpen}">${calOpen ? 'Semana' : MONTHS_ES[fromIso(weekAt || sel).getMonth()]} <span aria-hidden="true">${calOpen ? '▴' : '▾'}</span></button>`;
  let body;
  if (calOpen) {
    const { y, m } = calMonth;
    body = `<div class="cal-month"><div class="cm-head"><button type="button" class="arr" data-l-mon="-1" aria-label="Mes anterior">‹</button><b>${MONTHS_ES[m]} ${y}</b><button type="button" class="arr" data-l-mon="1" aria-label="Mes siguiente">›</button></div>
      <div class="cm-grid">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((x) => `<small>${x}</small>`).join('')}${monthGrid(y, m).filter((c, i, all) => i < 35 || all.slice(35).some((x) => x.inMonth)).map((c) => `${cell(c.day, c.inMonth ? '' : ' out')}<b>${fromIso(c.day).getDate()}</b>${dots(lists, c.day)}</button>`).join('')}</div></div>`;
  } else {
    const w0 = weekStart(weekAt || sel);
    body = `<div class="cal-week"><button type="button" class="wk-arr" data-l-week="-7" aria-label="Semana anterior">‹</button>${Array.from({ length: 7 }, (_, i) => addDays(w0, i)).map((day, i) => `${cell(day)}<small>${WDS[i]}</small><b>${fromIso(day).getDate()}</b>${dots(lists, day)}</button>`).join('')}<button type="button" class="wk-arr" data-l-week="7" aria-label="Semana siguiente">›</button></div>`;
  }
  return { pill, body };
}
function lcard(l, today, q) {
  const p = progress(docsOf(l.space), l.id);
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  const hit = q ? itemsOf(docsOf(l.space), l.id).filter((i) => i.name.toLowerCase().includes(q)).slice(0, 3).map((i) => esc(i.name)).join(', ') : '';
  const w = whenOf(l, today);
  const sub = hit ? `Contiene: ${hit}` : [p.total ? `${p.total - p.done} pendiente${p.total - p.done === 1 ? '' : 's'}` : 'Vacía', l.space === 'me' ? '' : esc(l.info.label)].filter(Boolean).join(' · ');
  const badge = l.date ? `<span class="when w-${w.when}"><b>${esc(w.when === 'soon' && w.days > 6 ? dateLabel(l) : w.text)}</b>${w.when === 'soon' && w.days <= 6 ? `<small>${esc(dateLabel(l))}</small>` : w.when === 'now' || l.end ? `<small>${esc(dateLabel(l))}</small>` : ''}</span>` : `<span class="cnt">${p.done}/${p.total}</span>`;
  return `<button type="button" class="lcard${w.when === 'past' ? ' past' : ''}" data-l-open="${ref(l.space, l.id)}"><span class="em" style="background:hsl(${hueOf(l.name)} 70% 92%)">${esc(l.emoji)}</span>
    <span class="tx"><b>${esc(l.name)}</b><small>${sub}</small><span class="pr"><i style="width:${pct}%"></i></span></span>
    <span class="rt">${badge}${l.date ? '' : people(l.info)}</span></button>`;
}
export function view() {
  const today = isoDay();
  const q = query.trim().toLowerCase();
  let lists = allLists();
  if (filter === 'me') lists = lists.filter((l) => l.space === 'me');
  if (filter === 'shared') lists = lists.filter((l) => l.space !== 'me');
  const cal = calendar(lists, today);
  if (q) lists = lists.filter((l) => l.name.toLowerCase().includes(q) || itemsOf(docsOf(l.space), l.id).some((i) => i.name.toLowerCase().includes(q)));
  const seg = [['all', 'Todas'], ['me', 'Mías'], ['shared', 'Compartidas']].map(([v, l]) => `<button type="button" data-l-filter="${v}" aria-selected="${filter === v}">${l}</button>`).join('');
  const sec = (title, arr, extra = '') => (arr.length ? `<div class="lsec">${title}${extra}</div>${arr.map((l) => lcard(l, today, q)).join('')}` : '');
  let body;
  if (selDay) {
    const on = lists.filter((l) => onDay(l, selDay));
    body = `<div class="lsec">${esc(selDay === today ? `Hoy · ${longDay(selDay)}` : longDay(selDay))}<button type="button" class="link" data-l-day="">Ver todas</button></div>
      ${on.map((l) => lcard(l, today, q)).join('') || '<p class="small mut lday-empty">Nada para este día.</p>'}
      <button type="button" class="lday-new" data-l-new="blank" data-l-date="${selDay}">＋ Nueva lista para el ${esc(shortDay(selDay))}</button>`;
  } else {
    const pl = plan(lists, today);
    body = sec('Próximas', pl.upcoming) + sec('Sin fecha', pl.undated)
      + (pl.past.length ? `<details class="lpast"><summary class="lsec">Pasadas (${pl.past.length})</summary>${pl.past.map((l) => lcard(l, today, q)).join('')}</details>` : '');
    if (!lists.length) body = `<div class="empty">${icon('list')}<h3>${q ? 'Nada encontrado' : 'Sin listas todavía'}</h3><p>${q ? 'Prueba con otra palabra.' : 'La compra del sábado, la maleta del viaje… Ponle fecha y la verás en el calendario.'}</p></div>`;
  }
  return `<div class="lv-head"><h1>Listas</h1>${cal.pill}</div>
    ${cal.body}
    <div class="cal-leg"><span><i></i>Mías</span><span><i class="sh"></i>Compartidas</span></div>
    <label class="lsearch">${icon('list')}<input id="lQuery" type="search" placeholder="Buscar en todas las listas" value="${esc(query)}" autocomplete="off"></label>
    <div class="seg lseg" role="tablist">${seg}</div>
    ${body}
    <div class="newl"><b>＋ Nueva lista</b><small>Empieza desde una plantilla</small>${tplPills()}</div>`;
}

/** Detalle de una lista (hoja a pantalla completa). */
export function openList(k, id) {
  openKey = { space: k, id };
  let d = document.querySelector('dialog.ldetail');
  if (!d) {
    d = document.createElement('dialog');
    d.className = 'sheet tall ldetail';
    d.addEventListener('close', () => { openKey = null; d.remove(); H.render(); });
    document.body.append(d);
    d.showModal();
  }
  drawOpen();
}
function drawOpen() {
  const d = document.querySelector('dialog.ldetail');
  if (!d || !openKey) return;
  const { space: k, id } = openKey;
  const l = findDoc(k, id);
  if (!l || l.deleted) { d.close(); return; }
  const info = spaceInfo(k);
  const g = grouped(docsOf(k), id), p = progress(docsOf(k), id);
  const w = whenOf(l, isoDay());
  const st = (l.date ? `📅 ${esc(dateLabel(l))}${w.when !== 'past' ? ` · ${esc(w.text)}` : ''} · ` : '') + (k === 'me' ? (H.getUid() ? 'En tu cuenta' : 'Solo en este móvil') : `Con ${esc(info.label)}`);
  const sync = status.get(k) === 'ok' ? ' · <span class="okc">● Sincronizado</span>' : status.get(k) === 'error' ? ' · <span class="errc">● Sin sincronizar</span>' : '';
  const row = (i) => `<div class="it${i.done ? ' done' : ''}"><button type="button" class="cbx${i.done ? ' on' : ''}" data-l-toggle="${ref(k, i.id)}" aria-label="${i.done ? 'Desmarcar' : 'Marcar'} ${esc(i.name)}"></button>
    <span class="n">${esc(i.name)}${nameOfBy(k, i.by) ? `<small>Añadido por ${esc(nameOfBy(k, i.by))}</small>` : ''}</span>
    ${i.done ? (i.qty > 1 ? `<span class="q">×${i.qty}</span>` : '') : `<span class="step"><button type="button" data-l-step="${ref(k, i.id)}" data-by="-1" aria-label="Menos">−</button><b>${i.qty}</b><button type="button" data-l-step="${ref(k, i.id)}" data-by="1" aria-label="Más">+</button></span>`}</div>`;
  const keep = d.querySelector('.lin input')?.value || '';
  const focus = document.activeElement?.closest?.('.lin');
  d.innerHTML = `<div class="ld-top"><div class="grab" aria-hidden="true"></div>
      <div class="ld-head"><button type="button" class="arr" data-l-close aria-label="Volver">${icon('left')}</button>
        <div class="tt"><h2>${esc(l.emoji)} ${esc(l.name)}</h2><small>${st}${sync}${k === 'me' ? ' · <button type="button" class="link sharel" data-l-share>👥 Compartir</button>' : ''}</small></div>
        <button type="button" class="arr" data-l-menu aria-label="Opciones">⋯</button></div>
      <div class="sumbar"><div class="sb-l"><small>Pendiente</small><b>${p.total - p.done} de ${p.total}</b><span class="sb-bar"><i style="width:${p.total ? Math.round((p.done / p.total) * 100) : 0}%"></i></span></div>${people(info)}<button type="button" class="paste-btn" data-l-paste="${ref(k, id)}">📋 Pegar lista</button></div>
      ${g.sections.length > 1 ? `<div class="ld-chips">${g.sections.map((x, i) => { const [em, h] = SECTION_META[x.section] || ['📦', 230]; return `<button type="button" class="ld-chip" style="--h:${h}" data-l-jump="${i}">${em} ${esc(x.section)} <b>${x.items.length}</b></button>`; }).join('')}</div>` : ''}</div>
    ${g.sections.map((s, i) => { const [em, h] = SECTION_META[s.section] || ['📦', 230]; return `<section class="lsect" id="lsec${i}" style="--h:${h}"><div class="sec"><span class="sec-ic" aria-hidden="true">${em}</span><span class="sec-t">${esc(s.section)}</span><span class="sec-n">${s.items.length}</span></div><div class="grp">${s.items.map(row).join('')}</div></section>`; }).join('')}
    ${!p.total ? '<div class="empty" style="padding:30px 0"><h3>Lista vacía</h3><p>Escribe abajo lo que necesitas.<br>Ej.: «3 aguacates» o «leche x2».<br>¿Lo tienes en una nota? Pulsa «📋 Pegar lista».</p></div>' : ''}
    ${g.done.length ? `<section class="lsect ldone" style="--h:155"><div class="sec"><span class="sec-ic" aria-hidden="true">✅</span><span class="sec-t">Cogido</span><span class="sec-n">${g.done.length}</span><button type="button" class="link" data-l-clear>Vaciar</button></div><div class="grp">${g.done.map(row).join('')}</div></section>` : ''}
    <div style="height:90px"></div>
    <form class="lin" data-l-add="${ref(k, id)}"><input name="t" placeholder="Añadir producto…" maxlength="80" autocomplete="off" enterkeyhint="done" value="${esc(keep)}"><button type="submit" class="btn primary">Añadir</button></form>`;
  if (focus) d.querySelector('.lin input').focus();
}
function refresh() { if (openKey) drawOpen(); H.render(); }

async function listMenu() {
  const { space: k, id } = openKey;
  const l = findDoc(k, id);
  const pick = await new Promise((res) => {
    const m = document.createElement('dialog');
    m.className = 'sheet lmenu';
    m.innerHTML = `<div class="grab" aria-hidden="true"></div><h2>${esc(l.emoji)} ${esc(l.name)}</h2>
      <button type="button" class="btn wide" data-v="date">${l.date ? 'Cambiar fecha' : 'Poner fecha'}</button>
      ${k === 'me' ? '<button type="button" class="btn wide" data-v="share">👥 Compartir con un grupo</button>' : ''}
      <button type="button" class="btn wide" data-v="rename">Cambiar nombre</button>
      <button type="button" class="btn wide" data-v="clear">Vaciar lo cogido</button>
      <button type="button" class="btn danger wide" data-v="del">Borrar lista</button>
      <button type="button" class="btn ghost wide" data-v="">Cancelar</button>`;
    m.onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { m.returnValue = b.dataset.v; m.close(); } };
    m.addEventListener('close', () => { res(m.returnValue); m.remove(); });
    document.body.append(m); m.showModal();
  });
  if (pick === 'share') shareList(k, id);
  else if (pick === 'date') {
    const r = await askDates(l.date, l.end, `${l.emoji} ${l.name}`);
    if (r) { touch(l, fixDates(r.date, r.end)); changed(k, [l]); }
  } else if (pick === 'rename') {
    const n = prompt('Nuevo nombre de la lista', l.name);
    if (n && n.trim()) { touch(l, { name: n.trim().slice(0, 80) }); changed(k, [l]); }
  } else if (pick === 'clear') clearAll(k, id);
  else if (pick === 'del') {
    if (!(await confirmSheet({ title: 'Borrar lista', text: `Se borra «${l.name}» con todos sus productos${k === 'me' ? '' : ' para todo el grupo'}.`, ok: 'Borrar', danger: true }))) return;
    const gone = removeList(docsOf(k), id);
    changed(k, gone);
    document.querySelector('dialog.ldetail')?.close();
    toast('Lista borrada', 'Deshacer', () => { gone.forEach((x) => touch(x, { deleted: false })); changed(k, gone); });
  }
}
/** Pasa una lista mía a un grupo (con todos sus productos). Desde ese momento la ve y edita todo el grupo. */
async function shareList(k, id) {
  const groups = spaces().filter((x) => x.group);
  if (!groups.length) { toast('Primero crea o únete a un grupo en «Compartido»'); return; }
  const l = findDoc(k, id);
  const to = await new Promise((res) => {
    const m = document.createElement('dialog');
    m.className = 'sheet lmenu lnew';
    m.innerHTML = `<form method="dialog"><div class="grab" aria-hidden="true"></div><h2>👥 Compartir «${esc(l.name)}»</h2>
      <p class="small mut" style="margin:-6px 0 4px">La lista pasa al grupo con todos sus productos. Todos podrán verla, marcar y añadir.</p>
      <div class="ln-opts">${groups.map((g, i) => `<label class="ln-opt"><input type="radio" name="s" value="${esc(g.key)}"${i === 0 ? ' checked' : ''}><span class="ln-ic">👥</span><span class="ln-tx"><b>${esc(g.label)}</b><small>${g.group.members?.length || 2} personas · se sincroniza</small></span><span class="ln-dot" aria-hidden="true"></span></label>`).join('')}</div>
      <button class="btn primary ln-go" value="ok">Compartir lista</button><button type="button" class="btn ghost ln-no">Cancelar</button></form>`;
    m.querySelector('.ln-no').onclick = () => m.close('');
    m.addEventListener('close', () => { res(m.returnValue === 'ok' ? new FormData(m.querySelector('form')).get('s') : ''); m.remove(); });
    document.body.append(m); m.showModal(); m.querySelector('.ln-go').focus({ preventScroll: true });
  });
  if (!to) return;
  const src = docsOf(k).filter((d) => !d.deleted && (d.id === id || (d.kind === 'item' && d.listId === id)));
  const t0 = Date.now(), me = myId(to);
  const copies = src.map((d, i) => ({ ...d, by: me, updated: t0 + i, deleted: false }));
  const dst = space(to).docs;
  for (const c of copies) { const j = dst.findIndex((x) => x.id === c.id); if (j >= 0) dst[j] = c; else dst.push(c); }
  const inDetail = !!document.querySelector('dialog.ldetail');
  if (inDetail) openKey = { space: to, id };   // antes de borrar la mía: la hoja sigue abierta con la del grupo
  changed(to, copies);
  changed(k, removeList(docsOf(k), id));
  setPick(to, id);
  if (!inDetail) openList(to, id);
  toast(`Lista compartida con ${spaceInfo(to).label}`);
}
function clearAll(k, id) {
  const gone = clearDone(docsOf(k), id);
  if (!gone.length) return;
  changed(k, gone);
  toast(`${gone.length} quitado${gone.length === 1 ? '' : 's'}`, 'Deshacer', () => { gone.forEach((x) => touch(x, { deleted: false })); changed(k, gone); });
}

/** Nueva lista: si hay grupos, pregunta con quién se comparte. */
// ---------- elegir fecha (nueva lista y «Cambiar fecha») ----------
function nextSat(today) { const d = fromIso(today).getDay(); return addDays(today, d === 6 ? 7 : 6 - d); }
function datesHtml(date, end, tpl) {
  const t = isoDay(), chips = [['', 'Sin fecha'], [t, 'Hoy'], [addDays(t, 1), 'Mañana'], [nextSat(t), `Sáb ${fromIso(nextSat(t)).getDate()}`]];
  const known = chips.some(([v]) => v === date);
  return `<div class="ln-lab">¿Para cuándo?</div>
    <div class="ln-chips">${chips.map(([v, lb]) => `<button type="button" class="ln-chip${v === date ? ' on' : ''}" data-d="${v}">${lb}</button>`).join('')}<button type="button" class="ln-chip${date && !known ? ' on' : ''}" data-d="pick">📅 ${date && !known ? esc(shortDay(date)) : 'Elegir…'}</button></div>
    <div class="ln-range"${date ? '' : ' hidden'}><label>${tpl === 'viaje' ? 'Ida' : 'Día'}<input type="date" name="d" value="${esc(date)}"></label><label>${tpl === 'viaje' ? 'Vuelta' : 'Hasta (opcional)'}<input type="date" name="e" value="${esc(end)}"${date ? ` min="${esc(addDays(date, 1))}"` : ''}></label></div>`;
}
function wireDates(root) {
  const d = root.querySelector('input[name=d]'), e = root.querySelector('input[name=e]'), range = root.querySelector('.ln-range');
  const mark = () => {
    const v = d.value;
    let hit = false;
    root.querySelectorAll('.ln-chip').forEach((c) => { const on = c.dataset.d !== 'pick' && c.dataset.d === v; hit ||= on; c.classList.toggle('on', on); });
    const pk = root.querySelector('.ln-chip[data-d=pick]');
    pk.classList.toggle('on', !!v && !hit);
    pk.textContent = `📅 ${v && !hit ? shortDay(v) : 'Elegir…'}`;
    range.hidden = !v;
    e.min = v ? addDays(v, 1) : '';
    if (e.value && v && e.value <= v) e.value = '';
    if (!v) e.value = '';
  };
  root.querySelector('.ln-chips').addEventListener('click', (ev) => {
    const c = ev.target.closest('.ln-chip');
    if (!c) return;
    if (c.dataset.d === 'pick') { range.hidden = false; if (!d.value) d.value = isoDay(); mark(); try { d.showPicker(); } catch { d.focus(); } return; }
    d.value = c.dataset.d; mark();
  });
  d.addEventListener('change', mark);
  return () => fixDates(d.value, e.value);
}
function askDates(date, end, title) {
  return new Promise((res) => {
    const m = document.createElement('dialog');
    m.className = 'sheet lmenu lnew';
    m.innerHTML = `<form method="dialog"><div class="grab" aria-hidden="true"></div><h2>${esc(title)}</h2>${datesHtml(date, end)}
      <button class="btn primary ln-go" value="ok">Guardar</button><button type="button" class="btn ghost ln-no">Cancelar</button></form>`;
    const read = wireDates(m);
    m.querySelector('.ln-no').onclick = () => m.close('');
    m.addEventListener('close', () => { res(m.returnValue === 'ok' ? read() : null); m.remove(); });
    document.body.append(m); m.showModal(); m.querySelector('.ln-go').focus({ preventScroll: true });
  });
}

async function askNew(tpl, presetSpace, presetDate = '') {
  const sps = spaces();
  const r = await new Promise((res) => {
    const m = document.createElement('dialog');
    m.className = 'sheet lmenu lnew';
    const t = TEMPLATES[tpl] || (tpl === 'nota' ? { name: '', emoji: '📋' } : { name: '', emoji: '📝' });
    const who = (s) => (s.group ? `${s.group.members?.length || 2} personas · se sincroniza` : 'Solo en tu cuenta');
    const pre = presetSpace || 'me';
    m.innerHTML = `<form method="dialog"><div class="grab" aria-hidden="true"></div><h2>${esc(t.emoji)} Nueva lista</h2>
      ${tpl === 'nota' ? '<label class="ln-lab">Pega tu nota<textarea name="b" class="ln-bulk" rows="6" placeholder="Compra:&#10;- 2 leche&#10;- Pan&#10;- Huevos x6"></textarea></label>' : ''}
      <label class="ln-lab">Nombre<input name="n" maxlength="80" value="${esc(t.name)}" placeholder="${tpl === 'nota' ? 'Se toma de la nota o pon uno' : 'Ej. Cumpleaños'}" enterkeyhint="done" autocomplete="off"></label>
      ${datesHtml(presetDate, '', tpl)}
      ${sps.length > 1 ? `<div class="ln-lab">¿Quién la ve?</div><div class="ln-opts">${sps.map((s) => `<label class="ln-opt"><input type="radio" name="s" value="${esc(s.key)}"${s.key === pre ? ' checked' : ''}><span class="ln-ic">${s.group ? '👥' : '👤'}</span><span class="ln-tx"><b>${esc(s.group ? s.label : 'Solo yo')}</b><small>${esc(who(s))}</small></span><span class="ln-dot" aria-hidden="true"></span></label>`).join('')}</div>` : ''}
      <button class="btn primary ln-go" value="ok">Crear lista</button>
      <button type="button" class="btn ghost ln-no" value="">Cancelar</button></form>`;
    const read = wireDates(m);
    if (tpl === 'nota') {
      const ta = m.querySelector('textarea'), nm = m.querySelector('input[name=n]'), go = m.querySelector('.ln-go');
      ta.addEventListener('input', () => {
        const n = parseBulk(ta.value).length;
        go.textContent = n ? `Crear lista con ${n} producto${n === 1 ? '' : 's'}` : 'Crear lista';
        if (!nm.dataset.edited) nm.value = bulkTitle(ta.value);
      });
      nm.addEventListener('input', () => { nm.dataset.edited = '1'; });
    }
    m.querySelector('.ln-no').onclick = () => m.close('');
    m.querySelector('input[name=n]').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); m.close('ok'); } });
    m.addEventListener('close', () => { const f = new FormData(m.querySelector('form')); res(m.returnValue === 'ok' ? { n: f.get('n'), s: f.get('s') || pre, b: f.get('b') || '', ...read() } : null); m.remove(); });
    document.body.append(m); m.showModal();
    if (tpl === 'nota') m.querySelector('textarea').focus();
    else if (tpl === 'blank' && sps.length < 2) m.querySelector('input[name=n]').focus(); else m.querySelector('.ln-go').focus({ preventScroll: true });
  });
  if (!r) return;
  const l = addList(r.s, tpl === 'nota' ? 'blank' : tpl, String(r.n || '').trim() || bulkTitle(r.b) || (tpl === 'nota' ? 'Lista' : ''), r.date, r.end);
  if (r.b) addMany(r.s, l.id, r.b);
  if (r.date) { selDay = ''; calMonth = null; }
  openList(r.s, l.id);
}

// ---------- eventos (delegados: funcionan aunque se redibuje) ----------
const parseRef = (s) => { const i = s.indexOf('|'); return [s.slice(0, i), s.slice(i + 1)]; };
document.addEventListener('click', (e) => {
  const t = e.target;
  let b;
  if ((b = t.closest('[data-l-toggle]'))) { const [k, id] = parseRef(b.dataset.lToggle); b.classList.toggle('on'); setTimeout(() => toggle(k, id), 140); return; }
  if ((b = t.closest('[data-l-step]'))) { const [k, id] = parseRef(b.dataset.lStep); step(k, id, Number(b.dataset.by)); return; }
  if ((b = t.closest('[data-l-pick]'))) { const [k, id] = parseRef(b.dataset.lPick); setPick(k, id); H.render(); return; }
  if ((b = t.closest('[data-l-open]'))) { const [k, id] = parseRef(b.dataset.lOpen); setPick(k, id); openList(k, id); return; }
  if ((b = t.closest('[data-l-new]'))) { askNew(b.dataset.lNew, b.dataset.lSpace, b.dataset.lDate || ''); return; }
  if ((b = t.closest('[data-l-day]'))) { const v = b.dataset.lDay; selDay = v && v !== selDay ? v : ''; weekAt = ''; if (selDay) { const d = fromIso(selDay); calMonth = { y: d.getFullYear(), m: d.getMonth() }; } H.render(); return; }
  if (t.closest('[data-l-cal]')) { calOpen = !calOpen; calMonth = weekAt ? { y: fromIso(weekAt).getFullYear(), m: fromIso(weekAt).getMonth() } : null; H.render(); return; }
  if ((b = t.closest('[data-l-mon]'))) { const n = Number(b.dataset.lMon); const d = new Date(calMonth.y, calMonth.m + n, 1); calMonth = { y: d.getFullYear(), m: d.getMonth() }; H.render(); return; }
  if ((b = t.closest('[data-l-week]'))) { weekAt = addDays(weekAt || selDay || isoDay(), Number(b.dataset.lWeek)); H.render(); return; }
  if ((b = t.closest('[data-l-filter]'))) { filter = b.dataset.lFilter; H.render(); return; }
  if (t.closest('[data-l-close]')) { document.querySelector('dialog.ldetail')?.close(); return; }
  if (t.closest('[data-l-menu]')) { listMenu(); return; }
  if (t.closest('[data-l-share]') && openKey) { shareList(openKey.space, openKey.id); return; }
  if ((b = t.closest('[data-l-jump]'))) { document.getElementById(`lsec${b.dataset.lJump}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if ((b = t.closest('[data-l-paste]'))) { const [k, id] = parseRef(b.dataset.lPaste); pasteSheet(k, id); return; }
  if (t.closest('[data-l-clear]') && openKey) { clearAll(openKey.space, openKey.id); }
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-l-add]');
  if (!f) return;
  e.preventDefault();
  const [k, id] = parseRef(f.dataset.lAdd);
  const inp = f.querySelector('input');
  const v = inp.value;
  inp.value = '';               // vaciar ANTES de añadir: al redibujar no debe volver el texto
  if (/\n/.test(v)) addMany(k, id, v); else addItem(k, id, v);
  const again = f.closest('dialog') ? null : `[data-l-add="${f.dataset.lAdd}"] input`;
  if (!f.closest('dialog')) requestAnimationFrame(() => document.querySelector(again)?.focus());
  else f.querySelector('input')?.focus();
});
document.addEventListener('paste', (e) => {
  const f = e.target.closest?.('[data-l-add]');
  const txt = e.clipboardData?.getData('text') || '';
  if (!f || !/\n/.test(txt.trim())) return;
  e.preventDefault();
  const [k, id] = parseRef(f.dataset.lAdd);
  e.target.value = '';
  addMany(k, id, txt);
});
document.addEventListener('input', (e) => {
  if (e.target.id !== 'lQuery') return;
  query = e.target.value;
  const pos = e.target.selectionStart;
  H.render();
  const q = $('#lQuery'); if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch { /* nada */ } }
});

/** Botón + en la pestaña Listas. */
export const startNew = () => askNew('blank', '', selDay);

/** Para la copia de seguridad completa. */
export const getStore = () => store;
export function setStore(obj) { store = validateStore(obj); for (const sp of Object.values(store.spaces)) sp.dirty = sp.docs.map((d) => d.id); persist(); refresh(); scheduleFlush(); }
export const hasLists = () => allLists().length > 0;
