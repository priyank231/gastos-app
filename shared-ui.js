// Pantallas del modo COMPARTIDO (Saldo, Movimientos, Ajustes) y su formulario.
import { MONTHS, eur, localISO, parseAmount, uid } from './core.js';
import { SHARED_CATS, MAX_MEMBERS, defaultShared, createGroup, newMember, groupLabel, partnerOf, nameOf, balance, transfers, debt, partsOf, equalParts, receiverOf,
  periodRange, periodEntries, periodStats, makeExport, validateExport, applyImport, validateShared, validateBook, defaultBook, sharedCSV, knownPlaces,
  normEntry, mergeEntries, PAY_METHODS, makeSettlement, settlements } from './shared.js';
import { inviteLink, inviteMessage, parseInvite, memberFor, claimedIds, newKey } from './invite.js';
import { historyXlsx, XLSX_MIME } from './exportxl.js';
import * as sync from './sync.js';
import * as quota from './quota.js';
import * as acct from './account-ui.js';
import { $, esc, dec, toast, banner, deliver, copyText, h2, icon, avatar, APP_VERSION, autoReadOn, setAutoRead,
  setScanStatus, scanTicket, describeScan, loadSheetJS, confirmSheet } from './ui.js';
import { putPhoto, getPhoto, delPhoto, compress, blobToDataURL, dataURLToBlob } from './photos.js';

const KEY = 'gastos.shared.v2', OLD_KEY = 'gastos.shared.v1';
const FILE_ACCEPT = '.json,application/json,text/plain,.txt';
let B = load();                          // todos mis grupos
let S = currentGroup();                          // el grupo que se está viendo
let paysOpen = false;                   // «Pagos liquidados» desplegado
let adding = false;                      // pantalla «nuevo grupo»
function currentGroup() { return B.groups.find((g) => g.groupId === B.current) || defaultShared(); }
let period = { kind: 'month', ref: new Date() };
let rerender = () => {};
let goShared = () => {};
let editing = null;                      // id del movimiento que se edita
let f = { settle: false, payerId: '', pct: 50, splitKind: 'half', cat: SHARED_CATS[0], photo: null, photoFile: null, removed: false,
  photoId: '', dateTouched: false, catTouched: false };
let scanToken = 0;

export function init(opts) {
  rerender = opts.render; goShared = opts.goShared || goShared;
  captureInvite();
  window.addEventListener('hashchange', () => { if (captureInvite()) { rerender(); if (!offerApp()) processInvite(); } });
  ensureSync();
  setTimeout(() => { if (!offerApp()) processInvite(); }, 0);
}

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY);          // v27 y anteriores: un solo grupo
    if (raw) return validateBook(JSON.parse(raw));
  } catch {
    try { if (raw) localStorage.setItem(`${KEY}.corrupt`, raw); } catch { /* nada */ }
    queueMicrotask(() => banner('Los datos compartidos estaban dañados: se guardó una copia aparte.'));
  }
  return defaultBook();
}
function persist() {
  if (S.groupId) {
    const i = B.groups.findIndex((g) => g.groupId === S.groupId);
    if (i >= 0) B.groups[i] = S; else B.groups.push(S);
    B.current = S.groupId;
  }
  try { localStorage.setItem(KEY, JSON.stringify(B)); }
  catch { banner('No se puede guardar en este navegador (modo privado o sin espacio).'); }
}
function save() { persist(); schedulePush(); }

// ---------- sincronización en tiempo real (Firebase, ver sync.js) ----------
const PUSHED_KEY = 'gastos.sync.pushed';           // id -> `updated` ya subido
let pushed = (() => { try { return JSON.parse(localStorage.getItem(PUSHED_KEY)) || {}; } catch { return {}; } })();
const savePushed = () => { try { localStorage.setItem(PUSHED_KEY, JSON.stringify(pushed)); } catch { /* opcional */ } };
let cloudGroup = null;                              // documento del grupo en la nube (cuentas con acceso, clave)
let syncGroup = '', synced = false, stopSync = null, syncStatus = 'off', pushTimer = 0, pushing = false, dirty = false;
let renamed = new Set(), nameDirty = false;     // lo que he cambiado yo y hay que subir
const STATUS = { off: 'Sin sincronizar', connecting: 'Conectando…', ok: 'Sincronizado ✓', cache: 'Sin conexión: se enviará al volver',
  error: 'No se pudo conectar. Se reintentará solo.', paused: 'Sincronización en pausa hasta mañana (límite diario gratuito). Tus datos siguen guardados en este móvil.' };
let lastOk = 0;
try { lastOk = Number(localStorage.getItem('gastos.sync.last')) || 0; } catch { /* opcional */ }
const syncLabel = () => STATUS[syncStatus] + (syncStatus === 'ok' && lastOk ? ` · ${new Date(lastOk).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : '');
export const getSyncStatus = () => syncStatus;
function setSyncStatus(s) {
  syncStatus = s;
  window.dispatchEvent(new Event('gastos:status'));
  if (s === 'ok') { lastOk = Date.now(); try { localStorage.setItem('gastos.sync.last', String(lastOk)); } catch { /* opcional */ } }
  const el = document.getElementById('syncState');
  if (el) el.textContent = syncLabel();
}

function schedulePush() {
  if (!syncGroup) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(flushPush, 500);
}
function membersPending() {
  const cloud = cloudGroup?.members || [];
  return nameDirty || renamed.size > 0 || S.members.some((m) => !cloud.some((c) => c.id === m.id)) || cloud.find((c) => c.id === S.meId)?.name !== S.members.find((m) => m.id === S.meId)?.name;
}
async function flushPush() {
  if (!syncGroup || !synced) return;       // antes de subir, esperamos a ver lo que ya hay en la nube
  if (pushing) { dirty = true; return; }
  const gid = syncGroup;
  const todo = S.entries.filter((e) => pushed[e.id] !== e.updated);
  const sent = todo.map((e) => [e.id, e.updated]);
  pushing = true; dirty = false;
  try {
    if (cloudGroup && membersPending()) {
      const mine = [S.meId, ...renamed], name = nameDirty ? S.name : null;
      await sync.pushMembers(gid, S.members, mine, name);
      renamed = new Set(); nameDirty = false;
    }
    if (todo.length) { const ok = new Set(await sync.pushEntries(gid, todo)); for (const [id, u] of sent) if (ok.has(id)) pushed[id] = u; savePushed(); }
    if (syncStatus !== 'cache') setSyncStatus('ok');
  } catch (err) { setSyncStatus(quota.statusFor(err)); }
  finally { pushing = false; if (dirty) schedulePush(); }
}

function onRemoteEntries(rows) {
  if (syncGroup !== S.groupId) return;
  if (quota.blocked()) { stopSync?.(); stopSync = null; setSyncStatus('paused'); return; }      // cuota diaria: se deja de escuchar hasta mañana
  const first = !synced;
  synced = true;
  const incoming = rows.map((r) => normEntry(r, S.members.map((m) => m.id))).filter(Boolean);
  if (!incoming.length) { if (first) flushPush(); return; }
  const m = mergeEntries(S.entries, incoming);
  const byId = new Map(m.entries.map((e) => [e.id, e]));
  for (const e of incoming) if (byId.get(e.id).updated === e.updated) pushed[e.id] = e.updated;   // ya está en la nube
  savePushed();
  if (m.added || m.updated) {
    S = { ...S, entries: m.entries };
    persist();
    rerender();
    if (!first) window.dispatchEvent(new Event('gastos:news'));       // cambio nuevo de tu pareja: punto en "Compartido"
  }
  if (first) flushPush(); else schedulePush();       // por si lo local es más nuevo
}
// Datos del grupo: personas y nombres (el mío lo manda mi móvil), cuentas con acceso y clave de invitación.
function onRemoteGroup(g) {
  if (syncGroup !== S.groupId) return;
  const before = JSON.stringify([joined(), inviteReady()]);
  cloudGroup = g;
  let changed = false, added = false;
  for (const r of Array.isArray(g.members) ? g.members : []) {
    const n = String(r?.name || '').slice(0, 30);
    if (!r?.id || !n) continue;
    const m = S.members.find((x) => x.id === r.id);
    if (!m) { if (S.members.length < MAX_MEMBERS) { S.members.push({ id: String(r.id), name: n }); added = changed = true; } }
    else if (m.id !== S.meId && !renamed.has(m.id) && m.name !== n) { m.name = n; changed = true; }
  }
  if (!nameDirty && typeof g.name === 'string' && g.name !== S.name) { S.name = g.name.slice(0, 40); changed = true; }
  if (Array.isArray(g.uids)) {
    if (g.inviteKey) { if (g.inviteKey !== S.inviteKey) { S.inviteKey = String(g.inviteKey).slice(0, 64); changed = true; } }
    else if (g.uids.includes(acct.getUser()?.uid)) {        // grupo privado sin clave (versión anterior): se le crea una
      if (!S.inviteKey) { S.inviteKey = newKey(); changed = true; }
      sync.setInviteKey(S.groupId, S.inviteKey).catch(() => {});
    }
  }
  if (changed) persist();
  if (changed || before !== JSON.stringify([joined(), inviteReady()])) rerender();
  if (added) { stopSync?.(); stopSync = null; syncGroup = ''; ensureSync(); }      // persona nueva: releer sus movimientos
  else if (membersPending()) schedulePush();
}
/** ¿Han entrado ya todos? */
function joined() {
  if (Array.isArray(cloudGroup?.uids)) return claimedIds(cloudGroup).length >= S.members.length;
  return S.members.every((m) => m.id === S.meId || S.entries.some((e) => e.payerId === m.id && !e.settle));        // sin cuentas: ya han apuntado algo
}

/** Arranca/para la sincronización según haya grupo. Se llama al abrir y al crear/unirse/salir. */
export async function ensureSync() {
  const gid = hasGroup() ? S.groupId : '';
  if (gid === syncGroup && (stopSync || !gid)) return;
  stopSync?.(); stopSync = null;
  if (syncGroup && syncGroup !== gid) {                  // al cambiar de grupo, lo que quede por subir del anterior se envía
    const prev = B.groups.find((g) => g.groupId === syncGroup);
    const rest = prev ? prev.entries.filter((e) => pushed[e.id] !== e.updated) : [];
    if (rest.length && synced) sync.pushEntries(syncGroup, rest).then((ok) => { for (const e of rest) if (ok.includes(e.id)) pushed[e.id] = e.updated; savePushed(); }).catch(() => {});
    renamed = new Set(); nameDirty = false;
  }
  syncGroup = gid; synced = false; cloudGroup = null;
  if (!gid) { setSyncStatus('off'); return; }
  setSyncStatus('connecting');
  try {
    await sync.ensureGroup(gid, S.members, S.meId, { protect: acct.hasAccount(), inviteKey: S.inviteKey, name: S.name });
    const stop = await sync.listen(gid, { onEntries: onRemoteEntries, onGroup: onRemoteGroup,
      onStatus: (s) => { if (syncGroup === gid) setSyncStatus(s); } });
    if (syncGroup !== gid) { stop(); return; }
    stopSync = stop;
  } catch (err) { if (syncGroup === gid) setSyncStatus(quota.statusFor(err)); }
}
export const kickSync = () => retrySync();
const retrySync = () => {
  if (!syncGroup) return;
  if (!stopSync) { syncGroup = ''; ensureSync(); } else flushPush();
};
window.addEventListener('online', retrySync);
let lastRecover = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  retrySync();
  if (Date.now() - lastRecover > 600000) recover();     // grupos añadidos desde otro dispositivo
});

export const hasGroup = () => !!S.groupId && !!S.meId;
export const isAdding = () => adding;
export const allGroups = () => B.groups;
/** Estado compartido (todos los grupos) para la copia completa / restaurarla en otro móvil. */
export const getState = () => B;
export function setState(next) {
  if (next && (next.groups || next.groupId)) B = validateBook(next);
  else { B = defaultBook(); setLeft([]); }
  S = currentGroup(); persist(); ensureSync(); schedulePush();
}
export const tabLabels = () => ({ mes: 'Saldo', hist: 'Movimientos', ajustes: 'Ajustes' });

function switchGroup(id) {
  B.current = id; S = currentGroup(); adding = false;
  persist(); ensureSync(); rerender();
}

// ---------- periodo ----------
const range = () => periodRange(period.kind, period.ref);
const fmtDay = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

export function title() {
  if (adding) return 'Nuevo grupo';
  if (!hasGroup()) return 'Compartido';
  const r = range();
  if (period.kind === 'all') return 'Todo el tiempo';
  if (period.kind === 'month') return `${MONTHS[period.ref.getMonth()]} ${period.ref.getFullYear()}`;
  return `${fmtDay(r.from)} - ${fmtDay(r.to)}`;
}
export function shift(dir) {
  if (adding || period.kind === 'all') return;
  const d = new Date(period.ref);
  if (period.kind === 'month') d.setMonth(d.getMonth() + dir, 1); else d.setDate(d.getDate() + 7 * dir);
  period.ref = d;
}
const periodLabelFile = () => {
  const r = range();
  return period.kind === 'all' ? 'todo' : period.kind === 'month' ? r.from.slice(0, 7) : `semana-${r.from}`;
};

// ---------- vistas ----------
const pasteBox = (id, btnId, label) => `<label style="margin-top:14px">O pega aquí el texto copiado<textarea id="${id}" rows="3" placeholder="Pega el texto que te mandó tu pareja"></textarea></label>
  <div class="row"><button class="btn" id="${btnId}">${label}</button></div>`;

function setupView() {
  const waiting = pendingInvite()
    ? `<section class="card set invite">${h2('Tienes una invitación')}<p class="mut">${acct.hasAccount() ? 'Pulsa para unirte al grupo.' : 'Crea tu cuenta o entra y te unirás automáticamente.'}</p>
      <div class="row"><button class="btn primary" id="gAccept">${acct.hasAccount() ? 'Unirme' : 'Crear cuenta o entrar'}</button></div>
      <div class="row"><button class="link" id="gDiscard">Descartar invitación</button></div></section>` : '';
  return `${B.groups.length ? '<div class="row"><button class="btn wide" id="gBack">‹ Volver a mis grupos</button></div>' : ''}${waiting}
  ${B.groups.length || waiting ? '' : `<section class="card start">${h2('Compartir gastos en 3 pasos')}<ol class="steps"><li><b>Crea el grupo</b> con los nombres.</li><li><b>Envía la invitación</b> por WhatsApp.</li><li><b>Apuntad los gastos</b>: la app dice quién debe a quién.</li></ol></section>`}
  <section class="card set">${h2('Crear un grupo', 'Para dos o para más: pareja, piso, viaje… Después envías el enlace por WhatsApp y cada persona entra con su cuenta.')}
    <label>Nombre del grupo (opcional)<input id="gName" maxlength="40" placeholder="Ej. Casa, Viaje a Roma"></label>
    <label>Tu nombre<input id="gMe" maxlength="30" placeholder="Ej. Priyank" value="${esc(acct.getProfile()?.name || '')}"></label>
    <label>Los demás (separa con comas)<input id="gPartner" maxlength="200" placeholder="Ej. Bea  ·  o  Bea, Raúl, Ana"></label>
    <div class="row"><button class="btn primary" id="gCreate">Crear grupo</button></div></section>
  <section class="card set">${h2('¿Te han invitado?', 'Copia el enlace en WhatsApp y pégalo aquí. También sirve el código del grupo.')}
    <div class="row"><button class="btn primary" id="gPasteLink">Pegar el enlace y unirme</button></div>
    <label style="margin-top:12px">O pégalo aquí<input id="gCode" autocapitalize="off" autocomplete="off" placeholder="Enlace o mensaje de WhatsApp"></label>
    <div class="row"><button class="btn" id="gJoinCode">Unirme</button></div></section>
  <details class="card adv"><summary>Avanzado: unirme con un archivo</summary><p class="small mut">Solo si no hay conexión con la nube.</p>
    <input type="file" id="gJoin" accept="${FILE_ACCEPT}">
    ${pasteBox('gPaste', 'gPasteBtn', 'Unirme con el texto')}</details>`;
}

const groupBar = () => `<div class="groups chips" role="group" aria-label="Mis grupos">${B.groups.map((g) => `<button type="button" class="chip${g.groupId === S.groupId ? ' on' : ''}" data-group="${esc(g.groupId)}" aria-pressed="${g.groupId === S.groupId}">${esc(groupLabel(g))}</button>`).join('')}<button type="button" class="chip add" data-newgroup>+ Grupo</button></div>`;

const PAL = 6;
/** Cabecera: nombre del grupo bien grande, quiénes están y, debajo, el resto de mis grupos. */
function groupHead() {
  const me = S.members.find((m) => m.id === S.meId), people = [me, ...S.members.filter((m) => m.id !== S.meId)];
  return `<section class="ghead"><span class="gtag">${icon('users')}Grupo compartido</span><h1 class="gname">${esc(groupLabel(S))}</h1>
    <div class="gpeople"><span class="gfaces">${people.slice(0, PAL).map((m) => avatar(m.name, 30, true)).join('')}</span><span>${people.length} personas · ${people.map((m) => (m.id === S.meId ? 'tú' : esc(m.name))).join(', ')}</span></div></section>
    ${groupBar()}`;
}

const NOINV = 'gastos.noinvite';
const hiddenInvites = () => { try { const a = JSON.parse(localStorage.getItem(NOINV) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
const hideInvite = (id) => { try { localStorage.setItem(NOINV, JSON.stringify([...new Set([...hiddenInvites(), id])].slice(-50))); } catch { /* opcional */ } };

/** Aviso de una línea mientras falte gente; se puede cerrar (invitar sigue en Ajustes). */
function inviteLine() {
  if (joined() || hiddenInvites().includes(S.groupId)) return '';
  const many = S.members.length > 2;
  const missing = S.members.length - (Array.isArray(cloudGroup?.uids) ? claimedIds(cloudGroup).length : 1);
  return `<div class="invline"><span>${many ? `Falta${missing === 1 ? '' : 'n'} ${missing} por entrar` : `Falta que entre ${esc(partnerOf(S).name)}`}</span>
    <button type="button" class="btn primary" data-invite ${inviteReady() ? '' : 'disabled'}>${icon('share')}Invitar</button>
    <button type="button" class="invx" data-hideinvite aria-label="Ocultar aviso">${icon('x')}</button></div>`;
}

const periodNav = () => `${periodBar()}${period.kind === 'all' ? '' : `<div class="pnav"><button type="button" data-shift="-1" aria-label="Periodo anterior">${icon('left')}</button><b>${esc(title())}</b><button type="button" data-shift="1" aria-label="Periodo siguiente">${icon('right')}</button></div>`}`;

/** En qué se ha gastado en el periodo, de mayor a menor. */
function categoryRows() {
  const sum = new Map();
  for (const e of periodEntries(S, range())) if (!e.settle) sum.set(e.category, (sum.get(e.category) || 0) + Math.round(e.amount * 100));
  const rows = [...sum].sort((a, b) => b[1] - a[1]), max = rows[0]?.[1] || 1;
  return rows.length ? `<div class="cats">${rows.slice(0, 5).map(([c, v]) => `<div class="crow">${avatar(c)}<div><div class="chead"><span>${esc(c)}</span><b>${eur(v / 100)}</b></div><div class="bar"><i style="width:${Math.max(4, Math.round((v / max) * 100))}%"></i></div></div></div>`).join('')}</div>` : '';
}

function inviteReady() { return !!cloudGroup && (!Array.isArray(cloudGroup.uids) || !!S.inviteKey); }
const inviteButtons = () => `<div class="row"><button class="btn primary wide" data-invite ${inviteReady() ? '' : 'disabled'}>${icon('share')}${inviteReady() ? 'Enviar invitación' : 'Preparando invitación…'}</button></div>
  <div class="row"><button class="btn wide" data-copylink ${inviteReady() ? '' : 'disabled'}>Copiar enlace</button></div>`;

const chips = (items, on) => items.map(([v, l]) => `<button type="button" class="chip${on === v ? ' on' : ''}" data-v="${esc(v)}" aria-pressed="${on === v}">${esc(l)}</button>`).join('');

function periodBar() {
  return `<div class="seg" role="group" aria-label="Periodo">
    ${[['week', 'Semana'], ['month', 'Mes'], ['all', 'Todo']].map(([k, l]) => `<button data-period="${k}" aria-selected="${period.kind === k}">${l}</button>`).join('')}</div>`;
}

function saldoView() {
  const s = S, many = s.members.length > 2, partner = partnerOf(s), bal = balance(s), st = periodStats(s, range()), pending = transfers(s);
  const tone = bal > 0 ? 'pos' : bal < 0 ? 'neg' : 'zero';
  const paidTotal = st.paidMe + st.paidPartner, pctMe = paidTotal > 0 ? Math.round((st.paidMe / paidTotal) * 100) : 50;
  const head = bal > 0 ? (many ? 'Te deben' : `${esc(partner.name)} te debe`) : bal < 0 ? (many ? 'Debes' : `Le debes a ${esc(partner.name)}`) : pending.length ? 'Tú estás en paz' : 'Estáis en paz';
  const who = !many || !pending.length ? '' : `<section class="card">${h2('Quién paga a quién', 'Los pagos justos para que todos queden en paz.')}
      ${pending.map((t) => `<button class="item" data-pay="${esc(`${t.from}|${t.to}`)}"><span><span><span class="t">${t.from === s.meId ? 'Tú' : esc(nameOf(s, t.from))} → ${t.to === s.meId ? 'tú' : esc(nameOf(s, t.to))}</span><small>Toca para liquidar</small></span></span><b>${eur(t.amount)}</b></button>`).join('')}</section>`;
  const pays = settlements(s);
  const recent = periodEntries(s, periodRange('all', new Date())).filter((e) => !e.settle).slice(0, 3);
  return `${groupHead()}${inviteLine()}<section class="card saldo ${tone}"><div class="state ${bal === 0 ? 'ok' : 'warn'}">${head}</div><div class="big ${tone}">${eur(Math.abs(bal))}</div>
      <div class="row"><button class="btn" id="gAddExp">${icon('plus')}Añadir gasto</button>${pending.length ? '<button class="btn primary" id="gSettle">Liquidar</button>' : ''}</div></section>
    ${who}
    <section class="card">${h2('Gastos del grupo', '«Tu parte» es lo que te corresponde pagar según el reparto de cada gasto.')}
      ${periodNav()}
      <div class="kpis">
        <div class="kpi"><span>Gastado en total</span><b>${eur(st.total)}</b></div>
        <div class="kpi"><span>Tu parte</span><b>${eur(st.myShare)}</b></div>
        <div class="kpi"><span>Pagaste tú</span><b>${eur(st.paidMe)}</b></div>
        <div class="kpi"><span>${many ? 'Pagaron los demás' : `Pagó ${esc(partner.name)}`}</span><b>${eur(st.paidPartner)}</b></div>
      </div>${paidTotal > 0 ? `<div class="split" role="img" aria-label="Reparto de lo pagado"><i style="width:${pctMe}%"></i></div><div class="split-leg"><span>Tú · ${pctMe}%</span><span>${many ? 'Los demás' : esc(partner.name)} · ${100 - pctMe}%</span></div>` : ''}
      ${categoryRows()}</section>
    <section class="card">${h2('Últimos gastos')}
      ${recent.length ? recent.map((e) => `<button class="item" data-sid="${esc(e.id)}"><span>${avatar(e.place || e.category)}<span><span class="t">${esc(e.place || e.category)}</span><small>${fmtDay(e.date)} · pagó ${e.payerId === s.meId ? 'tú' : esc(nameOf(s, e.payerId))}</small></span></span><b>${eur(e.amount)}</b></button>`).join('') : '<p class="small mut">Todavía no hay gastos. Pulsa «Añadir gasto».</p>'}
      ${recent.length ? '<div class="row"><button class="btn wide" data-gotab="hist">Ver todos los movimientos</button></div>' : ''}</section>
    <details class="card adv" data-paybox ${paysOpen ? 'open' : ''}><summary>Pagos liquidados (${pays.length}) y Excel</summary>
      ${pays.length ? pays.slice(0, 5).map(payRow).join('') : '<p class="small mut">Aún no hay ningún pago registrado.</p>'}
      ${pays.length > 5 ? `<p class="small mut">Y ${pays.length - 5} más en Movimientos y en el Excel.</p>` : ''}
      <div class="row"><button class="btn wide" data-histxl>${icon('file')}Excel del historial</button></div></details>`;
}

const fmtStamp = (ms) => new Date(ms).toLocaleString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const payTitle = (e) => {
  const to = receiverOf(S, e);
  return e.payerId === S.meId ? `Pagaste a ${esc(nameOf(S, to))}` : to === S.meId ? `${esc(nameOf(S, e.payerId))} te pagó` : `${esc(nameOf(S, e.payerId))} pagó a ${esc(nameOf(S, to))}`;
};

function payRow({ entry: e, debtBefore, rest }) {
  const bits = [esc(fmtDay(e.date)), esc(e.method), esc(e.note)].filter(Boolean).join(' · ');
  const debtLine = debtBefore ? `Se debía ${eur(debtBefore)} · ${rest ? `quedó ${eur(rest)}` : 'quedó saldado'}` : '';
  const log = e.by ? `Registrado por ${esc(nameOf(S, e.by))}${e.at ? ` el ${fmtStamp(e.at)}` : ''}` : '';
  return `<button class="item" data-sid="${esc(e.id)}"><span><span><span class="t">${payTitle(e)}</span><small>${[bits, debtLine, log].filter(Boolean).join('<br>')}</small></span></span><b>${eur(e.amount)}</b></button>`;
}

function splitText(e) {
  if (S.members.length === 2) return e.payerPct !== 50 ? ` (${e.payerPct}% suyo)` : '';
  const n = Object.values(partsOf(S, e)).filter(Boolean).length;
  return ` · entre ${n}`;
}

function listView() {
  const list = periodEntries(S, range());
  const body = list.length ? list.map((e) => {
    const who = nameOf(S, e.payerId);
    const sub = e.settle ? `${payTitle(e)}${e.method ? ` · ${esc(e.method)}` : ''}${e.by ? ` · registró ${esc(nameOf(S, e.by))}` : ''}` : `${esc(e.category)} · pagó ${esc(who)}${splitText(e)}`;
    const lead = e.photoId ? `<img class="thumb" alt="" data-photo="${esc(e.photoId)}">` : avatar(e.place || e.category);
    return `<div class="swipe" data-del-sid="${esc(e.id)}"><span class="swipe-bg">${icon('trash')}Borrar</span><button class="item" data-sid="${esc(e.id)}"><span>${lead}<span><span class="t">${esc(e.place || (e.settle ? 'Liquidación' : e.category))}</span><small>${fmtDay(e.date)} · ${sub}</small></span></span><b>${eur(e.amount)}</b></button></div>`;
  }).join('') : `<div class="empty">${icon('receipt')}<h3>Sin movimientos</h3><p>No hay gastos en este periodo.<br>Pulsa + para añadir el primero.</p></div>`;
  return `${groupHead()}${periodNav()}<p class="hint">Toca un movimiento para editarlo · desliza a la izquierda para borrarlo</p>${body}
    <div class="row"><button class="btn wide" data-histxl>${icon('file')}Excel del historial completo</button></div>`;
}

function ajustesView() {
  return `${groupHead()}<section class="card set">${h2('Grupo y personas', 'Los nombres los ven todos tal cual los escribas.')}
      <label>Nombre del grupo<input id="aGroup" maxlength="40" placeholder="${esc(groupLabel(S))}" value="${esc(S.name)}"></label>
      ${S.members.map((m) => `<label>${m.id === S.meId ? 'Tu nombre' : 'Persona'}<input data-name="${esc(m.id)}" maxlength="30" value="${esc(m.name)}"></label>`).join('')}
      <label style="margin-top:14px">Añadir otra persona<input id="aNew" maxlength="30" placeholder="Nombre"></label>
      <div class="row"><button class="btn" id="aAdd">Añadir persona</button></div></section>
    <section class="card set">${h2('Invitar', 'Envía el enlace: al abrirlo y entrar con su cuenta, la persona queda dentro.')}${inviteButtons()}</section>
    ${acct.accountCard()}
    <details class="card adv"><summary>Más opciones: sincronización, código y tickets</summary>
    <section class="set">${h2('Sincronización', 'Cada gasto compartido se guarda en la nube y lo ves en cualquier dispositivo entrando con tu cuenta. El código solo hace falta si usáis la app sin cuenta. Las fotos de tickets no se suben.')}
      <div class="small" id="syncState" role="status">${esc(syncLabel())}</div>
      <label>Código del grupo<input id="aCode" readonly value="${esc(S.groupId)}"></label>
      <div class="row"><button class="btn" id="aCopyCode">Copiar código</button></div>
      <div class="row"><button class="btn wide" data-histxl>${icon('file')}Excel del historial completo</button></div></section>
    <section class="set" style="margin-top:18px">${h2('Lectura de tickets', 'Al añadir una foto de un ticket, la app intenta leer importe, fecha y local y rellena el formulario para que lo revises. La foto se lee en tu móvil y no se envía a ningún sitio. La primera vez descarga el lector (unos 7 MB) y necesita conexión. Es una ayuda: a veces se equivoca.')}
      <label class="check"><input type="checkbox" id="aAuto" ${autoReadOn() ? 'checked' : ''}> Leer automáticamente al añadir la foto</label></section></details>
    <details class="card adv"><summary>Avanzado: copia manual sin Firebase</summary>
      <p class="small mut">Por si algún día cambia el servidor o no hay conexión. Con la sincronización activa no hace falta.</p>
      <h2>Enviar (todo el grupo)</h2>
      <label class="check"><input type="checkbox" id="gPhotos" checked> Incluir fotos de tickets</label>
      <div class="row"><button class="btn primary" id="gExpJson">${icon('share')}Enviar para fusionar</button></div>
      <div class="row"><button class="btn" id="gExpCsv">CSV (Excel)</button><button class="btn" id="gExpCopy">Copiar texto</button></div>
      <h2 style="margin-top:20px">Recibir</h2>
      <input type="file" id="aImport" accept="${FILE_ACCEPT}">
      ${pasteBox('aPaste', 'aPasteBtn', 'Fusionar texto pegado')}</details>
    <section class="card set">${h2('Salir de este grupo', 'Quita este grupo de tus dispositivos (los demás lo conservan). Exporta antes el Excel si quieres guardarlo.')}
      <button class="btn danger" id="aLeave" style="width:100%">Salir del grupo</button></section>
    <p class="ver">Versión ${APP_VERSION} · <button class="link upd" type="button">Actualizar app</button></p><p class="credit">Diseñado por Priyank Patel</p>`;
}

export function view(tab) {
  if (adding || !hasGroup()) return setupView();
  return tab === 'mes' ? saldoView() : tab === 'hist' ? listView() : ajustesView();
}

// ---------- eventos de las vistas ----------
export function afterRender(tab) {
  document.querySelectorAll('[data-period]').forEach((b) => {
    b.onclick = () => { period = { kind: b.dataset.period, ref: new Date() }; rerender(); };
  });
  document.querySelectorAll('img[data-photo]').forEach(async (img) => {
    const blob = await getPhoto(img.dataset.photo);
    if (blob) { img.src = URL.createObjectURL(blob); img.onload = () => URL.revokeObjectURL(img.src); }
  });
  document.querySelectorAll('[data-sid]').forEach((b) => { b.onclick = () => openForm(b.dataset.sid); });
  document.querySelectorAll('[data-invite]').forEach((b) => { b.onclick = sendInvite; });
  document.querySelectorAll('[data-copylink]').forEach((b) => { b.onclick = copyInvite; });
  document.querySelectorAll('[data-histxl]').forEach((b) => { b.onclick = exportHistory; });
  document.querySelectorAll('[data-group]').forEach((b) => { b.onclick = () => switchGroup(b.dataset.group); });
  document.querySelectorAll('[data-newgroup]').forEach((b) => { b.onclick = () => { adding = true; rerender(); }; });
  document.querySelectorAll('[data-shift]').forEach((b) => { b.onclick = () => { shift(Number(b.dataset.shift)); rerender(); }; });
  document.querySelectorAll('[data-gotab]').forEach((b) => { b.onclick = () => document.querySelector(`.tabs [data-tab=${b.dataset.gotab}]`).click(); });
  document.querySelectorAll('[data-hideinvite]').forEach((b) => { b.onclick = () => { hideInvite(S.groupId); rerender(); toast('Aviso oculto. Puedes invitar desde Ajustes.'); }; });
  document.querySelectorAll('[data-paybox]').forEach((d) => { d.ontoggle = () => { paysOpen = d.open; }; });
  document.querySelectorAll('[data-pay]').forEach((b) => { b.onclick = () => openSettle(b.dataset.pay); });

  if (adding || !hasGroup()) {
    const back = document.getElementById('gBack');
    if (back) back.onclick = () => { adding = false; S = currentGroup(); rerender(); };
    $('#gCreate').onclick = () => {
      S = createGroup($('#gMe').value, $('#gPartner').value, $('#gName').value);
      adding = false;
      save(); rerender(); ensureSync(); remember(S.groupId, S.meId);
      toast('Grupo creado. Ahora envía la invitación.');
    };
    $('#gJoinCode').onclick = () => useInvite($('#gCode').value);
    $('#gPasteLink').onclick = async () => {
      let t = '';
      try { t = await navigator.clipboard.readText(); } catch { /* sin permiso */ }
      if (!parseInvite(t)) return toast('No veo ningún enlace copiado. Pégalo en la casilla de abajo.');
      useInvite(t);
    };
    const accept = document.getElementById('gAccept');
    if (accept) accept.onclick = () => (acct.hasAccount() ? processInvite() : acct.startLogin('signup'));
    const dis = document.getElementById('gDiscard');
    if (dis) dis.onclick = () => { setPending(''); rerender(); };
    $('#gJoin').onchange = (e) => importFile(e);
    $('#gPasteBtn').onclick = () => importText($('#gPaste').value);
    return;
  }
  if (tab === 'mes') {
    $('#gAddExp').onclick = () => openForm(null);
    if ($('#gSettle')) $('#gSettle').onclick = () => openSettle();
  }
  if (tab === 'ajustes') {
    document.querySelectorAll('[data-name]').forEach((el) => {
      const rename = () => {
        const m = S.members.find((x) => x.id === el.dataset.name), n = el.value.trim().slice(0, 30);
        if (!m || !n || n === m.name) return;
        m.name = n; renamed.add(m.id); save();
      };
      el.addEventListener('input', rename); el.addEventListener('change', rename);
    });
    $('#aGroup').addEventListener('input', (ev) => { S.name = ev.target.value.trim().slice(0, 40); nameDirty = true; save(); });
    $('#aAdd').onclick = () => {
      const n = $('#aNew').value.trim();
      if (!n) return toast('Escribe su nombre');
      if (S.members.length >= MAX_MEMBERS) return toast(`Máximo ${MAX_MEMBERS} personas`);
      S.members.push(newMember(n)); save(); rerender();
      toast('Persona añadida. Envíale la invitación.');
    };
    $('#gExpJson').onclick = exportJson;
    $('#gExpCsv').onclick = exportCsv;
    $('#gExpCopy').onclick = exportCopy;
    acct.bindAccount();
    $('#aCopyCode').onclick = async () => toast(await copyText(S.groupId) ? 'Código copiado' : 'No se pudo copiar: selecciónalo y cópialo a mano');
    $('#aImport').onchange = (e) => importFile(e);
    $('#aPasteBtn').onclick = () => importText($('#aPaste').value);
    $('#aAuto').onchange = (e) => setAutoRead(e.target.checked);
    $('#aLeave').onclick = async () => {
      if (!(await confirmSheet({ title: `Salir de «${groupLabel(S)}»`, text: 'El grupo desaparece de tus dispositivos. Las demás personas lo conservan.', ok: 'Salir', danger: true }))) return;
      const id = S.groupId;
      for (const e of S.entries) if (e.photoId) await delPhoto(e.photoId).catch(() => {});
      B.groups = B.groups.filter((g) => g.groupId !== id); B.current = B.groups[0]?.groupId || '';
      S = currentGroup(); markLeft(id); persist(); ensureSync(); rerender(); forget(id);
      toast('Has salido del grupo');
    };
  }
}

// ---------- invitaciones por enlace ----------
const PENDING = 'gastos.invite', LEFT = 'gastos.left';
function pendingInvite() { try { return localStorage.getItem(PENDING) || ''; } catch { return ''; } }
function setPending(v) { try { if (v) localStorage.setItem(PENDING, v); else localStorage.removeItem(PENDING); } catch { /* opcional */ } }
function leftGroups() { try { return JSON.parse(localStorage.getItem('gastos.left')) || []; } catch { return []; } }
function setLeft(list) { try { localStorage.setItem(LEFT, JSON.stringify(list)); } catch { /* opcional */ } }
const markLeft = (id) => setLeft([...new Set([...leftGroups(), id])]);

/** Si la app se ha abierto con un enlace de invitación, lo guarda (sobrevive al registro) y limpia la dirección. */
function captureInvite() {
  if (!location.hash.includes('unirse=')) return false;
  const ok = !!parseInvite(location.hash);
  if (ok) setPending(location.hash);
  history.replaceState(null, '', location.pathname + location.search);
  return ok;
}

function useInvite(text) {
  const inv = parseInvite(text);
  if (!inv) return toast('Eso no parece un enlace de invitación');
  setPending(inviteLink('', inv.groupId, inv.key));
  processInvite();
}

const cleanMembers = (ms) => (Array.isArray(ms) ? ms : []).map((m) => ({ id: String(m?.id || ''), name: String(m?.name || '').slice(0, 30) || '?' })).filter((m) => m.id);
const stateFrom = (groupId, g, meId, key = '') => validateShared({ ...defaultShared(), groupId, name: g.name, inviteKey: g.inviteKey || key, members: cleanMembers(g.members), meId });

/** Entra en un grupo como la persona `member` (existente o nueva). */
async function adopt(groupId, g, member, key = '') {
  const uidNow = acct.getUser()?.uid;
  const me = { ...member }, name = acct.getProfile()?.name;
  if (name) me.name = name.slice(0, 30);
  const members = sync.mergeMembers(cleanMembers(g.members), [me], [me.id]);
  const who = Object.fromEntries((Array.isArray(g.uids) ? g.uids : []).map((u) => [u, memberFor(g, u)]).filter(([, m]) => m));
  const isNew = !cleanMembers(g.members).some((m) => m.id === me.id);
  if (uidNow && (Array.isArray(g.uids) || isNew)) await sync.claim(groupId, uidNow, me, who);
  S = stateFrom(groupId, { ...g, members }, me.id, key);
  adding = false;
  setLeft(leftGroups().filter((x) => x !== groupId));
  setPending('');
  save(); ensureSync(); goShared(); rerender(); remember(groupId, me.id);
  toast('¡Dentro! Ya compartís los gastos.', null, null, 8000);
  if (isIOS() && !isInstalled() && acct.hasAccount()) infoSheet('Ya estás dentro', 'Si tienes la app «Gastos» en tu pantalla de inicio, ábrela y entra con este mismo correo: el grupo aparecerá solo.');
}

let joining = false;
async function processInvite() {
  const inv = parseInvite(pendingInvite());
  if (!inv || joining || acct.locked()) return;
  joining = true;
  try {
    if (B.groups.some((g) => g.groupId === inv.groupId)) { setPending(''); switchGroup(inv.groupId); goShared(); return toast('Ya estás en este grupo'); }
    if (inv.key && !acct.hasAccount()) { goShared(); return toast('Para unirte necesitas una cuenta.', 'Crear cuenta', () => acct.startLogin('signup'), 10000); }
    if (inv.key && !acct.getUser()) return;                        // se reintenta cuando la sesión esté lista
    const uidNow = acct.getUser()?.uid;
    let g = null;
    try { g = await sync.fetchGroup(inv.groupId); }
    catch (err) { if (err?.code !== 'permission-denied') throw err; }       // privado y aún no soy miembro
    if ((!g || (Array.isArray(g.uids) && !g.uids.includes(uidNow))) && inv.key && uidNow) {
      await sync.joinWithKey(inv.groupId, uidNow, inv.key);
      g = await sync.fetchGroup(inv.groupId);
    }
    const members = cleanMembers(g?.members);
    if (members.length < 2) { setPending(''); goShared(); return toast('Ese grupo no existe o la invitación está incompleta', null, null, 8000); }
    const mine = members.find((m) => m.id === memberFor(g, uidNow));
    if (mine) return await adopt(inv.groupId, g, mine, inv.key);
    chooseWho(g, members, (m) => adopt(inv.groupId, g, m, inv.key).catch(() => toast('No se pudo unir. Vuelve a intentarlo.')));
  } catch (err) {
    goShared();
    toast(err?.code === 'permission-denied' ? 'La invitación no vale (grupo completo o enlace antiguo). Pide un enlace nuevo.' : 'No se pudo unir (¿hay conexión?). Pulsa «Unirme» para reintentar.', null, null, 10000);
  } finally { joining = false; }
}

function sheet(html) {
  const d = document.createElement('dialog');
  d.className = 'sheet';
  d.innerHTML = `<div class="grab" aria-hidden="true"></div>${html}`;
  document.body.append(d);
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return { d, close: () => { d.close(); d.remove(); } };
}
function infoSheet(title, text) {
  const { d, close } = sheet(`<h2>${esc(title)}</h2><p class="mut">${esc(text)}</p><div class="row"><button type="button" class="btn primary" data-ok>Entendido</button></div>`);
  d.querySelector('[data-ok]').onclick = close;
}

/** Elegir quién soy entre las personas libres, o entrar como alguien nuevo. */
function chooseWho(g, members, done) {
  const taken = claimedIds(g), free = members.filter((m) => !taken.includes(m.id));
  const { d, close } = sheet(`<h2>¿Quién eres?</h2>
    ${free.map((m) => `<div class="row"><button type="button" class="btn primary" data-who="${esc(m.id)}">Soy ${esc(m.name)}</button></div>`).join('')}
    ${members.length < MAX_MEMBERS ? '<div class="row"><button type="button" class="btn" data-new>Soy otra persona</button></div>' : ''}
    <div class="row"><button type="button" class="btn ghost" data-no>Cancelar</button></div>`);
  d.querySelector('[data-no]').onclick = () => { setPending(''); close(); rerender(); };
  d.querySelectorAll('[data-who]').forEach((b) => { b.onclick = () => { close(); done(members.find((m) => m.id === b.dataset.who)); }; });
  const other = d.querySelector('[data-new]');
  if (other) other.onclick = () => { close(); done(newMember(acct.getProfile()?.name || prompt('¿Cómo te llamas?') || 'Yo')); };
}

// ---------- en iPhone un enlace abre Safari: primero se ofrece la app instalada ----------
const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function offerApp() {
  if (!pendingInvite() || !isIOS() || isInstalled()) return false;
  const link = inviteLink(location.origin + location.pathname, parseInvite(pendingInvite()).groupId, parseInvite(pendingInvite()).key);
  const { d, close } = sheet(`<h2>¿Tienes la app instalada?</h2><p class="mut">iPhone abre los enlaces en Safari. Para usar tu app «Gastos»:</p>
    <div class="row"><button type="button" class="btn primary" data-app>Copiar invitación para mi app</button></div>
    <p class="small mut" data-steps hidden>Copiada ✓ Ahora abre <b>Gastos</b> en tu pantalla de inicio → <b>Compartido</b> → <b>+ Grupo</b> (si ya tienes alguno) → <b>Pegar el enlace y unirme</b>.</p>
    <div class="row"><button type="button" class="btn" data-web>Seguir aquí en Safari</button></div>`);
  d.querySelector('[data-app]').onclick = async () => { if (await copyText(link)) d.querySelector('[data-steps]').hidden = false; else toast('No se pudo copiar'); };
  d.querySelector('[data-web]').onclick = () => { close(); processInvite(); };
  return true;
}

// ---------- mis grupos en cualquier dispositivo (lista guardada en mi cuenta) ----------
async function updateIndex(fn) {
  const u = acct.getUser();
  if (!u || !acct.hasAccount()) return;
  try { const idx = await sync.readIndex(u.uid); const next = fn(idx); await sync.writeIndex(u.uid, next.list, next.left); } catch { /* se rehace en la próxima recuperación */ }
}
const remember = (id, meId) => updateIndex((i) => ({ list: [...i.list.filter((x) => x.id !== id), { id, meId }], left: i.left.filter((x) => x !== id) }));
const forget = (id) => updateIndex((i) => ({ list: i.list.filter((x) => x.id !== id), left: [...new Set([...i.left, id])] }));

let recovering = false;
/** Trae los grupos de mi cuenta que falten en este dispositivo y guarda en la cuenta los que haya aquí. */
async function recover() {
  const u = acct.getUser();
  if (!u || !acct.hasAccount() || recovering) return;
  recovering = true; lastRecover = Date.now();
  try {
    const idx = await sync.readIndex(u.uid);
    const left = [...new Set([...leftGroups(), ...idx.left])];
    const known = new Map(idx.list.map((x) => [x.id, x.meId]));
    for (const g of await sync.findMyGroups(u.uid).catch(() => [])) if (!known.has(g.id)) known.set(g.id, memberFor(g, u.uid));
    let added = 0;
    for (const [id, meId] of known) {
      if (!meId || left.includes(id) || B.groups.some((g) => g.groupId === id)) continue;
      try {
        const g = await sync.fetchGroup(id);
        if (!g) continue;
        const st = stateFrom(id, g, meId);
        if (!st.groupId) continue;
        const ids = st.members.map((m) => m.id);
        st.entries = (await sync.fetchEntries(id)).map((r) => normEntry(r, ids)).filter(Boolean);
        for (const e of st.entries) pushed[e.id] = e.updated;
        B.groups.push(st); added++;
      } catch { /* sin permiso o sin conexión: se reintenta */ }
    }
    savePushed();
    if (added) { if (!hasGroup()) { B.current = B.groups[0].groupId; S = currentGroup(); } persist(); ensureSync(); rerender(); toast(added === 1 ? 'Grupo recuperado de tu cuenta' : `${added} grupos recuperados de tu cuenta`); }
    const list = [...new Map([...idx.list.map((x) => [x.id, x]), ...B.groups.map((g) => [g.groupId, { id: g.groupId, meId: g.meId }])]).values()].filter((x) => !left.includes(x.id));
    setLeft(left);
    if (JSON.stringify([list, left]) !== JSON.stringify([idx.list, idx.left])) await sync.writeIndex(u.uid, list, left);
  } catch { /* sin conexión o reglas sin publicar */ } finally { recovering = false; }
}

/** Cuenta lista: aplica la invitación pendiente y recupera mis grupos. */
export async function onAccount() {
  if (pendingInvite()) await processInvite();
  await recover();
}

const currentLink = () => inviteLink(location.origin + location.pathname, S.groupId, Array.isArray(cloudGroup?.uids) ? S.inviteKey : '');
async function sendInvite() {
  const text = inviteMessage(currentLink(), S.members.find((m) => m.id === S.meId).name);
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (e) { if (e?.name === 'AbortError') return; }
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}
async function copyInvite() { toast(await copyText(currentLink()) ? 'Enlace copiado. Pégalo en el chat de tu pareja.' : 'No se pudo copiar'); }

// ---------- liquidar (total o una parte) ----------
const dlgL = $('#dlgL');
let payMethod = PAY_METHODS[0];

let payPair = '';
const pairOf = () => transfers(S).find((t) => `${t.from}|${t.to}` === payPair) || debt(S);
const pairText = (t) => (t.from === S.meId ? `Le debes ${eur(t.amount)} a ${nameOf(S, t.to)}` : t.to === S.meId ? `${nameOf(S, t.from)} te debe ${eur(t.amount)}` : `${nameOf(S, t.from)} debe ${eur(t.amount)} a ${nameOf(S, t.to)}`);

function drawSettle() {
  const d = pairOf();
  if (!d) return;
  const all = transfers(S);
  $('#lPairWrap').hidden = all.length < 2;
  $('#lPair').innerHTML = chips(all.map((t) => [`${t.from}|${t.to}`, `${nameOf(S, t.from)} → ${nameOf(S, t.to)}`]), `${d.from}|${d.to}`);
  $('#lDebt').textContent = pairText(d);
  const v = parseAmount($('#lAmount').value);
  const half = Math.round(d.amount * 50) / 100;
  $('#lQuick').innerHTML = [[dec(d.amount), `Todo · ${eur(d.amount)}`, v === d.amount], [dec(half), `Mitad · ${eur(half)}`, v === half && v !== d.amount], ['', 'Otra cantidad', v !== d.amount && v !== half]]
    .map(([val, l, on]) => `<button type="button" class="chip${on ? ' on' : ''}" data-v="${val}" aria-pressed="${on}">${l}</button>`).join('');
  $('#lMethod').innerHTML = chips(PAY_METHODS.map((m) => [m, m]), payMethod);
  const rest = v === null ? null : Math.round((d.amount - v) * 100) / 100;
  $('#lRest').textContent = rest === null ? '' : rest < 0 ? 'Es más de lo que se debe' : rest === 0 ? 'Deuda saldada ✓' : `Quedarán pendientes ${eur(rest)}`;
}

function openSettle(pair = '') {
  payPair = pair;
  const d = pairOf();
  if (!d) return toast('Estáis en paz: no hay nada que liquidar');
  payPair = `${d.from}|${d.to}`;
  payMethod = PAY_METHODS[0];
  $('#lAmount').value = dec(d.amount);
  $('#lDate').value = localISO();
  $('#lNote').value = '';
  $('#lError').hidden = true;
  drawSettle();
  dlgL.showModal();
}
$('#lPair').addEventListener('click', (ev) => { const b = ev.target.closest('[data-v]'); if (!b) return; payPair = b.dataset.v; $('#lAmount').value = dec(pairOf().amount); drawSettle(); });
$('#lQuick').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-v]');
  if (!b) return;
  $('#lAmount').value = b.dataset.v;
  drawSettle();
  if (!b.dataset.v) $('#lAmount').focus();
});
$('#lMethod').addEventListener('click', (ev) => { const b = ev.target.closest('[data-v]'); if (b) { payMethod = b.dataset.v; drawSettle(); } });
$('#lAmount').addEventListener('input', drawSettle);
$('#lCancel').onclick = () => dlgL.close();
$('#lForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  try {
    const d = pairOf();
    if (d && parseAmount($('#lAmount').value) > d.amount) throw new Error('No puedes pagar más de lo que se debe');
    const entry = makeSettlement(S, { from: d?.from, to: d?.to, amount: parseAmount($('#lAmount').value), date: $('#lDate').value, method: payMethod, note: $('#lNote').value });
    S.entries.push(entry);
    save(); dlgL.close(); rerender();
    const left = transfers(S).find((t) => t.from === entry.payerId && t.to === d.to);
    toast(`Pago de ${eur(entry.amount)} registrado. ${left ? `Quedan ${eur(left.amount)}.` : 'Deuda saldada.'}`, 'Deshacer', () => quickDelete(entry.id), 8000);
  } catch (err) { const p = $('#lError'); p.textContent = err.message; p.hidden = false; }
});

async function exportHistory() {
  try {
    if (!S.entries.length) return toast('Aún no hay movimientos');
    toast('Preparando el Excel…', null, null, 2500);
    await loadSheetJS();
    const res = await deliver(`historial-${groupLabel(S).replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 30)}-${localISO()}.xlsx`, new Blob([historyXlsx(window.XLSX, S)], { type: XLSX_MIME }), XLSX_MIME);
    if (res !== 'cancelled') toast(res === 'shared' ? 'Excel enviado' : 'Excel descargado (busca en Descargas / Archivos)');
  } catch (err) { toast(err.message || 'No se pudo exportar', null, null, 8000); }
}

// ---------- exportar / importar ----------
async function buildExport(withPhotos) {
  const r = null;                       // la copia manual siempre lleva todo
  const entries = S.entries;
  const photos = {};
  if (withPhotos) {
    for (const e of entries) {
      if (!e.photoId) continue;
      const blob = await getPhoto(e.photoId);
      if (blob) photos[e.photoId] = await blobToDataURL(blob);
    }
  }
  return makeExport(S, r, photos);
}

async function exportJson() {
  try {
    const exp = await buildExport($('#gPhotos').checked);
    const res = await deliver('gastos-compartidos-todo.json', JSON.stringify(exp), 'application/json');
    if (res !== 'cancelled') toast(res === 'shared' ? 'Listo. Tu pareja lo abre en Ajustes → Recibir.' : 'Archivo descargado (busca en Descargas / Archivos).', null, null, 8000);
  } catch { toast('No se pudo exportar'); }
}
async function exportCsv() {
  const res = await deliver('gastos-compartidos-todo.csv', sharedCSV(S, periodEntries(S, null)), 'text/csv');
  if (res !== 'cancelled') toast(res === 'shared' ? 'CSV enviado' : 'CSV descargado (busca en Descargas / Archivos)');
}
async function exportCopy() {
  try {
    const exp = await buildExport(false);
    const ok = await copyText(JSON.stringify(exp));
    toast(ok ? 'Copiado (sin fotos). Pégalo en un mensaje a tu pareja.' : 'No se pudo copiar. Usa "Enviar para fusionar".', null, null, 8000);
  } catch { toast('No se pudo exportar'); }
}

async function importFile(ev) {
  const file = ev.target.files[0];
  if (!file) return;
  try { await importText(await file.text()); }
  finally { ev.target.value = ''; }
}

async function importText(raw) {
  try {
    const a = raw.indexOf('{'), b = raw.lastIndexOf('}');
    if (a < 0 || b <= a) throw new Error('No es un archivo de gastos compartidos');
    const exp = validateExport(JSON.parse(raw.slice(a, b + 1)));
    const target = hasGroup() && !adding ? S : B.groups.find((g) => g.groupId === exp.groupId);
    const joiningNow = !target;
    if (joiningNow) {
      const iAm = exp.members.find((m) => m.id !== exp.from);
      if (!confirm(`Te unes al grupo de ${exp.members.find((m) => m.id === exp.from).name} como "${iAm.name}". ¿Continuar?`)) return;
    }
    const { shared, stats } = applyImport(target || defaultShared(), exp);
    S = shared; adding = false; save(); ensureSync();
    for (const [id, url] of Object.entries(exp.photos)) {
      if (!(await getPhoto(id))) await putPhoto(id, await dataURLToBlob(url)).catch(() => {});
    }
    rerender();
    toast(joiningNow ? `Te uniste al grupo: ${stats.added} movimientos` : `Fusionado: ${stats.added} nuevos, ${stats.updated} actualizados, ${stats.skipped} ya estaban`, null, null, 8000);
  } catch (err) { toast(err instanceof SyntaxError ? 'El texto no es válido (¿se copió entero?)' : (err.message || 'Archivo no válido'), null, null, 8000); }
}

// ---------- formulario de movimiento ----------
const dlg = $('#dlgS');
const find = (id) => S.entries.find((e) => e.id === id);

export function openAdd() { openForm(null); }

/** Borra un movimiento sin abrir el formulario (deslizar). Se puede deshacer. */
export function quickDelete(id) {
  const e = find(id);
  if (!e) return;
  const before = { ...e };
  e.deleted = true; e.delBy = S.meId; e.updated = Date.now();
  save(); rerender();
  toast('Borrado', 'Deshacer', () => { Object.assign(e, before, { deleted: false, updated: Date.now() }); save(); rerender(); });
}

function openForm(id = null) {
  const settle = false;                    // los pagos nuevos se crean en la hoja «Liquidar»
  editing = id;
  scanToken++;
  const e = id ? find(id) : null;
  const isSettle = e ? e.settle : settle;
  f = { settle: isSettle, payerId: e ? e.payerId : S.meId, pct: e ? e.payerPct : 50,
    splitKind: e ? (e.payerPct === 50 ? 'half' : e.payerPct === 0 ? 'other' : 'custom') : 'half',
    cat: e ? e.category : SHARED_CATS[0], photo: null, photoFile: null, removed: false, photoId: e ? e.photoId : '',
    dateTouched: !!e, catTouched: !!e, who: S.members.map((m) => m.id), amounts: {} };
  if (S.members.length > 2) {
    f.splitKind = 'equal';
    if (e && !e.settle) {
      const parts = Object.entries(partsOf(S, e)).filter(([, c]) => c > 0);
      const values = parts.map(([, c]) => c);
      f.who = parts.map(([id]) => id);
      f.amounts = Object.fromEntries(parts.map(([id, c]) => [id, dec(c / 100)]));
      if (Math.max(...values) - Math.min(...values) > 1) f.splitKind = 'amounts';
    }
  }
  const bal = balance(S);
  $('#sTitle').textContent = isSettle ? (e ? 'Editar pago entre vosotros' : 'Pago entre vosotros') : (e ? 'Editar gasto compartido' : 'Nuevo gasto compartido');
  $('#sAmount').value = e ? dec(e.amount) : (isSettle && bal !== 0 ? dec(Math.abs(bal)) : '');
  $('#sPlace').value = e ? e.place : '';
  $('#sNote').value = e ? e.note : '';
  $('#sDate').value = e ? e.date : localISO();
  for (const x of ['sAmount', 'sPlace', 'sDate']) $(`#${x}`).classList.remove('auto');
  setScanStatus($('#sScanStatus'), '');
  $('#sPlaces').replaceChildren(...knownPlaces(S).slice(0, 30).map((p) => Object.assign(document.createElement('option'), { value: p })));
  for (const id2 of ['sPlaceLabel', 'sCatWrap', 'sSplitWrap', 'sNoteLabel', 'sPhotoWrap']) $(`#${id2}`).hidden = isSettle;
  $('#sDelete').hidden = !e;
  $('#sError').hidden = true;
  drawForm();
  dlg.showModal();
  $('#sAmount').focus();
}

function drawForm() {
  const members = S.members.map((m) => [m.id, m.id === S.meId ? `${m.name} (tú)` : m.name]);
  $('#sPayerLegend').textContent = f.settle ? 'Quién paga' : 'Quién pagó';
  const other = S.members.find((m) => m.id !== f.payerId)?.name || 'el otro';
  $('#sPayer').innerHTML = chips(members, f.payerId);
  $('#sCats').innerHTML = chips(SHARED_CATS.map((c) => [c, c]), f.cat);
  const many = S.members.length > 2;
  $('#sSplit').innerHTML = chips(many ? [['equal', 'A partes iguales'], ['amounts', 'Importe por persona']] : [['half', 'Mitad y mitad'], ['other', `Todo para ${other}`], ['custom', 'Otro %']], f.splitKind);
  $('#sPeople').innerHTML = !many || f.settle ? '' : f.splitKind === 'equal'
    ? `<p class="small mut">¿Entre quiénes?</p><div class="chips">${S.members.map((m) => `<button type="button" class="chip${f.who.includes(m.id) ? ' on' : ''}" data-p="${esc(m.id)}" aria-pressed="${f.who.includes(m.id)}">${esc(m.name)}</button>`).join('')}</div>`
    : `${S.members.map((m) => `<label>${esc(m.name)}<input data-amt="${esc(m.id)}" inputmode="decimal" placeholder="0,00" value="${esc(f.amounts[m.id] || '')}"></label>`).join('')}<p class="rest" id="sLeft"></p>`;
  drawLeft();
  $('#sPctLabel').hidden = f.splitKind !== 'custom';
  if (f.splitKind === 'custom') $('#sPct').value = String(f.pct);
  const pv = $('#sPhotoPrev');
  const showing = !!(f.photo || (f.photoId && !f.removed));
  $('#sPhotoRemove').hidden = !showing;
  $('#sRead').hidden = !f.photoFile;
  pv.hidden = !showing;
  if (f.photo) pv.src = URL.createObjectURL(f.photo.blob);
  else if (f.photoId && !f.removed) getPhoto(f.photoId).then((b) => { if (b) pv.src = URL.createObjectURL(b); else pv.hidden = true; });
}

function drawLeft() {
  const el = document.getElementById('sLeft');
  if (!el) return;
  const total = parseAmount($('#sAmount').value) || 0;
  const rest = Math.round((total - Object.values(f.amounts).reduce((a, v) => a + (parseAmount(v) || 0), 0)) * 100) / 100;
  el.textContent = rest === 0 ? 'Reparto completo ✓' : rest > 0 ? `Falta repartir ${eur(rest)}` : `Sobran ${eur(-rest)}`;
}
$('#sPeople').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-p]');
  if (!b) return;
  const id = b.dataset.p;
  f.who = f.who.includes(id) ? f.who.filter((x) => x !== id) : [...f.who, id];
  drawForm();
});
$('#sPeople').addEventListener('input', (ev) => { const id = ev.target.dataset.amt; if (id) { f.amounts[id] = ev.target.value; drawLeft(); } });
$('#sAmount').addEventListener('input', drawLeft);

/** Reparto elegido en el formulario, en euros por persona. Devuelve { parts, pct } o { error }. */
function formParts(amount) {
  if (S.members.length === 2) {
    const pct = f.splitKind === 'half' ? 50 : f.splitKind === 'other' ? 0 : Number($('#sPct').value);
    if (!Number.isInteger(pct) || pct < 0 || pct > 100) return { error: 'El % debe ser un número entero entre 0 y 100.' };
    const owed = Math.round((amount * 100 * (100 - pct)) / 100), other = S.members.find((m) => m.id !== f.payerId).id;
    return { pct, parts: { [f.payerId]: (Math.round(amount * 100) - owed) / 100, [other]: owed / 100 } };
  }
  let parts;
  if (f.splitKind === 'equal') {
    if (!f.who.length) return { error: 'Elige entre quiénes se reparte.' };
    parts = equalParts(amount, [...f.who].sort((a) => (a === f.payerId ? 1 : -1)));        // los céntimos sueltos no van a quien pagó
  } else {
    parts = Object.fromEntries(S.members.map((m) => [m.id, parseAmount(f.amounts[m.id] || '') || 0]).filter(([, v]) => v > 0));
    if (Math.round(Object.values(parts).reduce((a, v) => a + v * 100, 0)) !== Math.round(amount * 100)) return { error: 'La suma del reparto debe coincidir con el importe.' };
  }
  return { parts, pct: Math.round(((parts[f.payerId] || 0) / amount) * 100) };
}

const pick = (sel, key, after) => $(sel).addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-v]');
  if (!b) return;
  f[key] = b.dataset.v;
  if (after) after();
  drawForm();
});
pick('#sPayer', 'payerId');
pick('#sCats', 'cat', () => { f.catTouched = true; });
pick('#sSplit', 'splitKind', () => { if (S.members.length === 2) f.pct = f.splitKind === 'half' ? 50 : f.splitKind === 'other' ? 0 : (Number($('#sPct').value) || 50); });

// --- foto y lectura del ticket ---
for (const id of ['sAmount', 'sPlace']) $(`#${id}`).addEventListener('input', (e) => e.target.classList.remove('auto'));
$('#sDate').addEventListener('input', (e) => { f.dateTouched = true; e.target.classList.remove('auto'); });

async function readPhoto(file) {
  const my = ++scanToken;
  const st = $('#sScanStatus');
  try {
    const p = await scanTicket(file, { categories: SHARED_CATS, el: st });
    if (my !== scanToken) return;
    const free = (el) => !el.value.trim() || el.classList.contains('auto');
    const put = (el, v) => { el.value = v; el.classList.add('auto'); };
    if (p.amount != null && free($('#sAmount'))) put($('#sAmount'), dec(p.amount));
    if (p.place && free($('#sPlace'))) put($('#sPlace'), p.place);
    if (p.date && !f.dateTouched) put($('#sDate'), p.date);
    if (p.category && !f.catTouched && SHARED_CATS.includes(p.category)) { f.cat = p.category; drawForm(); }
    const d = describeScan(p);
    setScanStatus(st, d.text, d.kind);
  } catch (err) {
    if (my === scanToken) setScanStatus(st, `${err.message || 'No se pudo leer el ticket'}. Rellénalo a mano.`, 'warn');
  }
}

async function onPhoto(ev) {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  try {
    f.photo = { blob: await compress(file), id: f.photoId || uid() };
    f.photoFile = file;
    f.removed = false;
    drawForm();
  } catch { toast('No se pudo leer la foto'); return; }
  if (autoReadOn()) readPhoto(file);
  else setScanStatus($('#sScanStatus'), 'Pulsa "Leer el ticket" para rellenar los datos.', '');
}
$('#sShot').onclick = () => $('#sFileCam').click();
$('#sPick').onclick = () => $('#sFilePick').click();
$('#sFileCam').onchange = onPhoto;
$('#sFilePick').onchange = onPhoto;
$('#sRead').onclick = () => { if (f.photoFile) readPhoto(f.photoFile); };
$('#sPhotoRemove').onclick = () => { f.photo = null; f.photoFile = null; f.removed = true; scanToken++; setScanStatus($('#sScanStatus'), ''); drawForm(); };
$('#sCancel').onclick = () => dlg.close();
dlg.addEventListener('close', () => { scanToken++; });

const fail = (m) => { const p = $('#sError'); p.textContent = m; p.hidden = false; };

$('#sForm').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const amount = parseAmount($('#sAmount').value);
  const date = $('#sDate').value;
  if (amount === null) return fail('Escribe un importe válido (mayor que 0).');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail('Elige una fecha.');
  const old = editing ? find(editing) : null;
  const split = f.settle ? { pct: 0, parts: { [S.members.find((m) => m.id !== f.payerId && m.id === receiverOf(S, old))?.id || S.members.find((m) => m.id !== f.payerId).id]: amount } } : formParts(amount);
  if (split.error) return fail(split.error);
  const pct = split.pct;
  let photoId = f.removed ? '' : f.photoId || '';
  try {
    if (f.photo) { photoId = f.photo.id; await putPhoto(photoId, f.photo.blob); }
    else if (f.removed && f.photoId) await delPhoto(f.photoId).catch(() => {});
  } catch { toast('No se pudo guardar la foto; el gasto se guarda sin ella'); photoId = f.removed ? '' : f.photoId || ''; }
  const prev = editing ? find(editing) : null;
  const entry = { method: prev?.method || '', by: prev ? prev.by || '' : S.meId, delBy: '', at: prev ? prev.at || 0 : Date.now(), debtBefore: prev?.debtBefore || 0,
    id: editing || uid(), date, amount, place: f.settle ? '' : $('#sPlace').value.trim().slice(0, 60),
    category: f.settle ? 'Liquidación' : f.cat, note: f.settle ? prev?.note || '' : $('#sNote').value.trim().slice(0, 120),
    payerId: f.payerId, payerPct: pct, parts: split.parts, settle: f.settle, photoId, updated: Date.now(), deleted: false };
  const i = S.entries.findIndex((e) => e.id === entry.id);
  if (i >= 0) S.entries[i] = entry; else S.entries.push(entry);
  save();
  scanToken++;
  dlg.close();
  rerender();
  toast(f.settle ? `Pago registrado: ${eur(amount)}` : `Guardado: ${eur(amount)} en ${entry.place || entry.category}`);
});

$('#sDelete').onclick = () => {
  const e = find(editing);
  if (!e) return;
  const before = { ...e };
  e.deleted = true; e.delBy = S.meId; e.updated = Date.now();  // tombstone: el borrado también se propaga al fusionar
  save(); dlg.close(); rerender();
  toast('Borrado', 'Deshacer', () => { Object.assign(e, before, { deleted: false, updated: Date.now() }); save(); rerender(); });
};

// ---------- integración con el modo Individual y con el importador de extractos ----------
export const partnerName = () => (hasGroup() ? partnerOf(S).name : '');

/** Lo que me ha costado de verdad este mes de los gastos compartidos (mi parte en todos los grupos, sin liquidaciones). */
export function myMonthShare(y, m) {
  const mm = String(m).padStart(2, '0');
  const last = String(new Date(y, m, 0).getDate()).padStart(2, '0');
  return Math.round(B.groups.reduce((a, g) => a + periodStats(g, { from: `${y}-${mm}-01`, to: `${y}-${mm}-${last}` }).myShare, 0) * 100) / 100;
}

/** Movimientos compartidos ya registrados (para no duplicar al importar). */
export const sharedExisting = () => B.groups.flatMap((g) => g.entries.filter((e) => !e.deleted).map((e) => ({ date: e.date, amount: e.amount })));

/**
 * Crea movimientos compartidos desde un extracto.
 * items: { kind: 'shared' | 'partner', date, amount (positivo), place, category, direction: 'in' | 'out' }
 *  - shared: pagué yo, a medias.
 *  - partner: pago entre vosotros (in = me lo hace mi pareja a mí; out = se lo hago yo a ella).
 */
export function addImported(items) {
  if (!hasGroup()) return 0;
  const now = Date.now();
  for (const it of items) {
    const base = { id: uid(), date: it.date, amount: it.amount, note: 'Importado del extracto', photoId: '', by: S.meId, at: now, updated: now, deleted: false };
    if (it.kind === 'shared') {
      S.entries.push({ ...base, place: String(it.place || '').slice(0, 60), category: SHARED_CATS.includes(it.category) ? it.category : 'Otros',
        payerId: S.meId, payerPct: Math.round(100 / S.members.length), parts: equalParts(it.amount, [...S.members].sort((a) => (a.id === S.meId ? 1 : -1)).map((m) => m.id)), settle: false });
    } else {
      const other = partnerOf(S).id, from = it.direction === 'in' ? other : S.meId;
      S.entries.push({ ...base, place: '', category: 'Liquidación', payerId: from, payerPct: 0, parts: { [from === other ? S.meId : other]: it.amount }, settle: true });
    }
  }
  save();
  return items.length;
}
