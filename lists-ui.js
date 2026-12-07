// Listas: estado local, sincronización y pantallas (tarjeta del inicio, pestaña Listas y detalle de una lista).
// Espacios: 'me' (mis listas; en la nube de mi cuenta si tengo) y 'g:<grupo>' (compartidas con un grupo).
import { newList, newItem, mergeDocs, touch, listsOf, grouped, progress, clearDone, removeList, findPending, validateStore, TEMPLATES, itemsOf } from './lists.js';
import { pushDocs, listenDocs } from './lists-sync.js';
import { groupLabel } from './shared.js';
import { $, esc, toast, confirmSheet, icon, hueOf } from './ui.js';

const KEY = 'gastos.lists', PICK = 'gastos.lists.pick';
let store = load();
let H = { getUid: () => '', getGroups: () => [], render: () => {} };
let filter = 'all', query = '';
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
function addList(k, tpl = 'super', name = '') {
  const t = TEMPLATES[tpl] || { name: 'Lista', emoji: '📝', items: [] };
  const l = newList(name || t.name, t.emoji, myId(k));
  const items = t.items.map((n, i) => newItem(l.id, n, myId(k), l.created + i + 1));
  space(k).docs.push(l, ...items);
  setPick(k, l.id);
  changed(k, [l, ...items]);
  return l;
}
function addItem(k, listId, text) {
  const name = String(text || '').trim();
  if (!name) return;
  const m = /^(\d{1,2})\s*[x×]?\s+(.+)$/i.exec(name) || /^(.+?)\s*[x×]\s*(\d{1,2})$/i.exec(name);
  const [qty, nm] = m ? (/^\d/.test(m[1]) ? [Number(m[1]), m[2]] : [Number(m[2]), m[1]]) : [1, name];
  const docs = docsOf(k), same = findPending(docs, listId, nm);
  if (same) { touch(same, { qty: Math.min(99, same.qty + qty) }); changed(k, [same]); return; }
  const it = newItem(listId, nm, myId(k), Date.now(), qty);
  docs.push(it); changed(k, [it]);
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
const tplPills = (k = '') => `<div class="tpls">${Object.entries(TEMPLATES).map(([t, v]) => `<button type="button" class="pill" data-l-new="${t}"${k ? ` data-l-space="${esc(k)}"` : ''}>${v.emoji} ${esc(v.name)}</button>`).join('')}<button type="button" class="pill" data-l-new="blank"${k ? ` data-l-space="${esc(k)}"` : ''}>＋ Otra</button></div>`;

/** Tarjeta «Mis listas» del inicio. */
export function homeCard() {
  const lists = allLists();
  if (!lists.length) {
    return `<section class="card lhome"><div class="lh-head"><span class="lh-ic">${icon('list')}</span><h2>Mis listas</h2></div>
      <p class="small mut" style="margin:2px 0 10px">La compra, la maleta del viaje, cosas de casa… Compártelas con tu grupo.</p>${tplPills()}</section>`;
  }
  let { k, id } = getPick();
  let cur = lists.find((l) => l.space === k && l.id === id) || lists[0];
  const g = grouped(docsOf(cur.space), cur.id);
  const pending = g.sections.flatMap((s) => s.items);
  const tabs = lists.map((l) => {
    const n = progress(docsOf(l.space), l.id);
    return `<button type="button" class="ltab${l === cur ? ' on' : ''}" data-l-pick="${ref(l.space, l.id)}">${esc(l.emoji)} ${esc(l.name)}<b>${n.total - n.done}</b></button>`;
  }).join('');
  const rows = pending.slice(0, 5).map((i) => `<div class="li-row"><button type="button" class="cbx" data-l-toggle="${ref(cur.space, i.id)}" aria-label="Marcar ${esc(i.name)}"></button><span class="n">${esc(i.name)}</span>${i.qty > 1 ? `<span class="q">×${i.qty}</span>` : ''}${who(cur.space, i.by)}</div>`).join('');
  const more = pending.length > 5 ? `<button type="button" class="link small" data-l-open="${ref(cur.space, cur.id)}">Ver ${pending.length - 5} más</button>` : '';
  return `<section class="card lhome">
    <div class="lh-head"><span class="lh-ic">${icon('list')}</span><h2>Mis listas</h2>${people(cur.info)}<button type="button" class="link" data-l-open="${ref(cur.space, cur.id)}">Abrir</button></div>
    <div class="ltabs" role="tablist">${tabs}</div>
    ${rows || '<p class="small mut" style="margin:8px 0 2px">Todo cogido ✓</p>'}${more}
    <form class="li-add" data-l-add="${ref(cur.space, cur.id)}"><span>+</span><input name="t" placeholder="Añadir a ${esc(cur.name)}" maxlength="80" autocomplete="off" enterkeyhint="done"></form></section>`;
}

/** Pestaña Listas. */
export function view() {
  const q = query.trim().toLowerCase();
  let lists = allLists();
  if (filter === 'me') lists = lists.filter((l) => l.space === 'me');
  if (filter === 'shared') lists = lists.filter((l) => l.space !== 'me');
  if (q) lists = lists.filter((l) => l.name.toLowerCase().includes(q) || itemsOf(docsOf(l.space), l.id).some((i) => i.name.toLowerCase().includes(q)));
  const cards = lists.map((l) => {
    const p = progress(docsOf(l.space), l.id);
    const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
    const hit = q ? itemsOf(docsOf(l.space), l.id).filter((i) => i.name.toLowerCase().includes(q)).slice(0, 3).map((i) => esc(i.name)).join(', ') : '';
    return `<button type="button" class="lcard" data-l-open="${ref(l.space, l.id)}"><span class="em" style="background:hsl(${hueOf(l.name)} 70% 92%)">${esc(l.emoji)}</span>
      <span class="tx"><b>${esc(l.name)}</b><small>${hit ? `Contiene: ${hit}` : l.space === 'me' ? 'Solo tú' : `Con ${esc(l.info.label)}`}</small><span class="pr"><i style="width:${pct}%"></i></span></span>
      <span class="rt"><span class="cnt">${p.done}/${p.total}</span>${people(l.info)}</span></button>`;
  }).join('');
  const seg = [['all', 'Todas'], ['me', 'Mías'], ['shared', 'Compartidas']].map(([v, l]) => `<button type="button" data-l-filter="${v}" aria-selected="${filter === v}">${l}</button>`).join('');
  return `<div class="lv-head"><h1>Listas</h1></div>
    <label class="lsearch">${icon('list')}<input id="lQuery" type="search" placeholder="Buscar en todas las listas" value="${esc(query)}" autocomplete="off"></label>
    <div class="seg lseg" role="tablist">${seg}</div>
    ${cards || `<div class="empty">${icon('list')}<h3>${q ? 'Nada encontrado' : 'Sin listas todavía'}</h3><p>${q ? 'Prueba con otra palabra.' : 'Crea la primera con una plantilla.'}</p></div>`}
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
  const st = k === 'me' ? (H.getUid() ? 'En tu cuenta' : 'Solo en este móvil') : `Con ${esc(info.label)}`;
  const sync = status.get(k) === 'ok' ? ' · <span class="okc">● Sincronizado</span>' : status.get(k) === 'error' ? ' · <span class="errc">● Sin sincronizar</span>' : '';
  const row = (i) => `<div class="it${i.done ? ' done' : ''}"><button type="button" class="cbx${i.done ? ' on' : ''}" data-l-toggle="${ref(k, i.id)}" aria-label="${i.done ? 'Desmarcar' : 'Marcar'} ${esc(i.name)}"></button>
    <span class="n">${esc(i.name)}${nameOfBy(k, i.by) ? `<small>Añadido por ${esc(nameOfBy(k, i.by))}</small>` : ''}</span>
    ${i.done ? (i.qty > 1 ? `<span class="q">×${i.qty}</span>` : '') : `<span class="step"><button type="button" data-l-step="${ref(k, i.id)}" data-by="-1" aria-label="Menos">−</button><b>${i.qty}</b><button type="button" data-l-step="${ref(k, i.id)}" data-by="1" aria-label="Más">+</button></span>`}</div>`;
  const keep = d.querySelector('.lin input')?.value || '';
  const focus = document.activeElement?.closest?.('.lin');
  d.innerHTML = `<div class="ld-top"><div class="grab" aria-hidden="true"></div>
      <div class="ld-head"><button type="button" class="arr" data-l-close aria-label="Volver">${icon('left')}</button>
        <div class="tt"><h2>${esc(l.emoji)} ${esc(l.name)}</h2><small>${st}${sync}</small></div>
        <button type="button" class="arr" data-l-menu aria-label="Opciones">⋯</button></div>
      <div class="sumbar"><div><small>Pendiente</small><b>${p.total - p.done} de ${p.total}</b></div>${people(info)}</div></div>
    ${g.sections.map((s) => `<div class="sec">${esc(s.section)}</div><div class="grp">${s.items.map(row).join('')}</div>`).join('')}
    ${!p.total ? '<div class="empty" style="padding:30px 0"><h3>Lista vacía</h3><p>Escribe abajo lo que necesitas.<br>Ej.: «3 aguacates» o «leche x2».</p></div>' : ''}
    ${g.done.length ? `<div class="sec">Cogido (${g.done.length})<button type="button" class="link" data-l-clear>Vaciar</button></div><div class="grp">${g.done.map(row).join('')}</div>` : ''}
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
      <button type="button" class="btn wide" data-v="rename">Cambiar nombre</button>
      <button type="button" class="btn wide" data-v="clear">Vaciar lo cogido</button>
      <button type="button" class="btn danger wide" data-v="del">Borrar lista</button>
      <button type="button" class="btn ghost wide" data-v="">Cancelar</button>`;
    m.onclick = (e) => { const b = e.target.closest('[data-v]'); if (b) { m.returnValue = b.dataset.v; m.close(); } };
    m.addEventListener('close', () => { res(m.returnValue); m.remove(); });
    document.body.append(m); m.showModal();
  });
  if (pick === 'rename') {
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
function clearAll(k, id) {
  const gone = clearDone(docsOf(k), id);
  if (!gone.length) return;
  changed(k, gone);
  toast(`${gone.length} quitado${gone.length === 1 ? '' : 's'}`, 'Deshacer', () => { gone.forEach((x) => touch(x, { deleted: false })); changed(k, gone); });
}

/** Nueva lista: si hay grupos, pregunta con quién se comparte. */
async function askNew(tpl, presetSpace) {
  const sps = spaces();
  let k = presetSpace || 'me', name = '';
  if (tpl === 'blank' || (sps.length > 1 && !presetSpace)) {
    const r = await new Promise((res) => {
      const m = document.createElement('dialog');
      m.className = 'sheet lmenu lnew';
      const t = TEMPLATES[tpl] || { name: '', emoji: '📝' };
      const who = (s) => (s.group ? `${s.group.members?.length || 2} personas · se sincroniza` : 'Solo en tu cuenta');
      m.innerHTML = `<form method="dialog"><div class="grab" aria-hidden="true"></div><h2>${esc(t.emoji)} Nueva lista</h2>
        <label class="ln-lab">Nombre<input name="n" maxlength="80" value="${esc(t.name)}" placeholder="Ej. Cumpleaños" enterkeyhint="done" autocomplete="off"></label>
        ${sps.length > 1 ? `<div class="ln-lab">¿Quién la ve?</div><div class="ln-opts">${sps.map((s, i) => `<label class="ln-opt"><input type="radio" name="s" value="${esc(s.key)}"${i === 0 ? ' checked' : ''}><span class="ln-ic">${s.group ? '👥' : '👤'}</span><span class="ln-tx"><b>${esc(s.group ? s.label : 'Solo yo')}</b><small>${esc(who(s))}</small></span><span class="ln-dot" aria-hidden="true"></span></label>`).join('')}</div>` : ''}
        <button class="btn primary ln-go" value="ok">Crear lista</button>
        <button type="button" class="btn ghost ln-no" value="">Cancelar</button></form>`;
      m.querySelector('.ln-no').onclick = () => m.close('');
      m.querySelector('input[name=n]').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); m.close('ok'); } });
      m.addEventListener('close', () => { const f = new FormData(m.querySelector('form')); res(m.returnValue === 'ok' ? { n: f.get('n'), s: f.get('s') || 'me' } : null); m.remove(); });
      document.body.append(m); m.showModal(); if (sps.length < 2) m.querySelector('input[name=n]').focus(); else m.querySelector('.ln-go').focus({ preventScroll: true });
    });
    if (!r) return;
    k = r.s; name = String(r.n || '').trim();
  }
  const l = addList(k, tpl, name);
  openList(k, l.id);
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
  if ((b = t.closest('[data-l-new]'))) { askNew(b.dataset.lNew, b.dataset.lSpace); return; }
  if ((b = t.closest('[data-l-filter]'))) { filter = b.dataset.lFilter; H.render(); return; }
  if (t.closest('[data-l-close]')) { document.querySelector('dialog.ldetail')?.close(); return; }
  if (t.closest('[data-l-menu]')) { listMenu(); return; }
  if (t.closest('[data-l-clear]') && openKey) { clearAll(openKey.space, openKey.id); }
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-l-add]');
  if (!f) return;
  e.preventDefault();
  const [k, id] = parseRef(f.dataset.lAdd);
  const inp = f.querySelector('input');
  addItem(k, id, inp.value);
  inp.value = '';
  const again = f.closest('dialog') ? null : `[data-l-add="${f.dataset.lAdd}"] input`;
  if (!f.closest('dialog')) requestAnimationFrame(() => document.querySelector(again)?.focus());
  else f.querySelector('input')?.focus();
});
document.addEventListener('input', (e) => {
  if (e.target.id !== 'lQuery') return;
  query = e.target.value;
  const pos = e.target.selectionStart;
  H.render();
  const q = $('#lQuery'); if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch { /* nada */ } }
});

/** Botón + en la pestaña Listas. */
export const startNew = () => askNew('blank');

/** Para la copia de seguridad completa. */
export const getStore = () => store;
export function setStore(obj) { store = validateStore(obj); for (const sp of Object.values(store.spaces)) sp.dirty = sp.docs.map((d) => d.id); persist(); refresh(); scheduleFlush(); }
export const hasLists = () => allLists().length > 0;
