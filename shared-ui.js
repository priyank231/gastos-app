// Pantallas del modo COMPARTIDO (Saldo, Movimientos, Ajustes) y su formulario.
import { MONTHS, eur, localISO, parseAmount, uid } from './core.js';
import { SHARED_CATS, defaultShared, createGroup, partnerOf, nameOf, balance, periodRange, periodEntries, periodStats,
  makeExport, validateExport, applyImport, validateShared, sharedCSV, knownPlaces, normEntry, mergeEntries,
  PAY_METHODS, debt, makeSettlement, settlements } from './shared.js';
import { inviteLink, inviteMessage, parseInvite, memberFor, newKey } from './invite.js';
import { historyXlsx, XLSX_MIME } from './exportxl.js';
import * as sync from './sync.js';
import * as quota from './quota.js';
import * as acct from './account-ui.js';
import { $, esc, dec, toast, banner, deliver, copyText, h2, icon, avatar, APP_VERSION, autoReadOn, setAutoRead,
  setScanStatus, scanTicket, describeScan, loadSheetJS, confirmSheet } from './ui.js';
import { putPhoto, getPhoto, delPhoto, compress, blobToDataURL, dataURLToBlob } from './photos.js';

const KEY = 'gastos.shared.v1';
const FILE_ACCEPT = '.json,application/json,text/plain,.txt';
let S = load();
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
  window.addEventListener('hashchange', () => { if (captureInvite()) { rerender(); processInvite(); } });
  ensureSync();
  setTimeout(processInvite, 0);
}

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    if (raw) return validateShared(JSON.parse(raw));
  } catch {
    try { if (raw) localStorage.setItem(`${KEY}.corrupt`, raw); } catch { /* nada */ }
    queueMicrotask(() => banner('Los datos compartidos estaban dañados: se guardó una copia aparte.'));
  }
  return defaultShared();
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch { banner('No se puede guardar en este navegador (modo privado o sin espacio).'); }
  schedulePush();
}

// ---------- sincronización en tiempo real (Firebase, ver sync.js) ----------
const PUSHED_KEY = 'gastos.sync.pushed';           // id -> `updated` ya subido
let pushed = (() => { try { return JSON.parse(localStorage.getItem(PUSHED_KEY)) || {}; } catch { return {}; } })();
const savePushed = () => { try { localStorage.setItem(PUSHED_KEY, JSON.stringify(pushed)); } catch { /* opcional */ } };
let cloudGroup = null;                              // documento del grupo en la nube (cuentas con acceso, clave)
let syncGroup = '', synced = false, stopSync = null, syncStatus = 'off', pushTimer = 0, pushing = false, dirty = false, membersPushed = '';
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
async function flushPush() {
  if (!syncGroup || !synced) return;       // antes de subir, esperamos a ver lo que ya hay en la nube
  if (pushing) { dirty = true; return; }
  const gid = syncGroup;
  const todo = S.entries.filter((e) => pushed[e.id] !== e.updated);
  const sent = todo.map((e) => [e.id, e.updated]);
  const mem = JSON.stringify(S.members);
  pushing = true; dirty = false;
  try {
    if (mem !== membersPushed) { await sync.pushMembers(gid, S.members); membersPushed = mem; }
    if (todo.length) { const ok = new Set(await sync.pushEntries(gid, todo)); for (const [id, u] of sent) if (ok.has(id)) pushed[id] = u; savePushed(); }
    if (syncStatus !== 'cache') setSyncStatus('ok');
  } catch (err) { setSyncStatus(quota.statusFor(err)); }
  finally { pushing = false; if (dirty) schedulePush(); }
}

function onRemoteEntries(rows) {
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
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* opcional */ }
    rerender();
    if (!first) window.dispatchEvent(new Event('gastos:news'));       // cambio nuevo de tu pareja: punto en "Compartido"
  }
  if (first) flushPush(); else schedulePush();       // por si lo local es más nuevo
}
// Datos del grupo: nombre de la pareja (el mío lo manda mi móvil), cuántas cuentas hay y la clave de invitación.
function onRemoteGroup(g) {
  const before = JSON.stringify([joined(), inviteReady()]);
  cloudGroup = g;
  let changed = false;
  const p = partnerOf(S), r = Array.isArray(g.members) ? g.members.find((x) => x && x.id === p?.id) : null;
  const n = r && String(r.name || '').slice(0, 30);
  if (n && n !== p.name) { p.name = n; changed = true; }
  if (Array.isArray(g.uids)) {
    if (g.inviteKey) { if (g.inviteKey !== S.inviteKey) { S.inviteKey = String(g.inviteKey).slice(0, 64); changed = true; } }
    else if (g.uids.includes(acct.getUser()?.uid)) {        // grupo privado sin clave (versión anterior): se le crea una
      if (!S.inviteKey) { S.inviteKey = newKey(); changed = true; }
      sync.setInviteKey(S.groupId, S.inviteKey).catch(() => {});
    }
  }
  if (changed) { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* opcional */ } }
  membersPushed = JSON.stringify(S.members);
  if (changed || before !== JSON.stringify([joined(), inviteReady()])) rerender();
}
/** ¿Ya está mi pareja dentro? */
function joined() {
  if (Array.isArray(cloudGroup?.uids)) return cloudGroup.uids.length >= 2;
  return S.entries.some((e) => e.payerId !== S.meId && !e.settle);        // grupo sin cuentas: ya ha apuntado algo
}

/** Arranca/para la sincronización según haya grupo. Se llama al abrir y al crear/unirse/salir. */
export async function ensureSync() {
  const gid = hasGroup() ? S.groupId : '';
  if (gid === syncGroup && (stopSync || !gid)) return;
  stopSync?.(); stopSync = null;
  if (syncGroup !== gid && (!gid || syncGroup)) { pushed = {}; savePushed(); }
  syncGroup = gid; synced = false; cloudGroup = null;
  if (!gid) { setSyncStatus('off'); return; }
  setSyncStatus('connecting');
  try {
    await sync.ensureGroup(gid, S.members, S.meId, { protect: acct.hasAccount(), inviteKey: S.inviteKey });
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
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') retrySync(); });

export const hasGroup = () => !!S.groupId && !!S.meId;
/** Estado compartido para la copia completa / restaurarla en otro móvil. */
export const getState = () => S;
export function setState(next) { S = validateShared(next); save(); ensureSync(); }
export const tabLabels = () => ({ mes: 'Saldo', hist: 'Movimientos', ajustes: 'Ajustes' });

// ---------- periodo ----------
const range = () => periodRange(period.kind, period.ref);
const fmtDay = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

export function title() {
  if (!hasGroup()) return 'Compartido';
  const r = range();
  if (period.kind === 'all') return 'Todo el tiempo';
  if (period.kind === 'month') return `${MONTHS[period.ref.getMonth()]} ${period.ref.getFullYear()}`;
  return `${fmtDay(r.from)} - ${fmtDay(r.to)}`;
}
export function shift(dir) {
  if (period.kind === 'all') return;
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
  return `${waiting}<section class="card set" id="gMine" hidden></section>
  <section class="card set">${h2('Invita a tu pareja', 'Creas el grupo y le mandas un enlace por WhatsApp. Al abrirlo y entrar con su cuenta, queda unida sin códigos.')}
    <label>Tu nombre<input id="gMe" maxlength="30" placeholder="Ej. Priyank" value="${esc(acct.getProfile()?.name || '')}"></label>
    <label>Nombre de tu pareja<input id="gPartner" maxlength="30" placeholder="Ej. Bea"></label>
    <div class="row"><button class="btn primary" id="gCreate">Crear grupo</button></div></section>
  <section class="card set">${h2('¿Te han invitado?', 'Si el enlace no abre esta app (pasa en iPhone con la app instalada), cópialo en WhatsApp y pégalo aquí. También sirve el código del grupo.')}
    <div class="row"><button class="btn primary" id="gPasteLink">Pegar el enlace y unirme</button></div>
    <label style="margin-top:12px">O pégalo aquí<input id="gCode" autocapitalize="off" autocomplete="off" placeholder="Enlace o mensaje de WhatsApp"></label>
    <div class="row"><button class="btn" id="gJoinCode">Unirme</button></div></section>
  <details class="card adv"><summary>Avanzado: unirme con un archivo</summary><p class="small mut">Solo si no hay conexión con la nube.</p>
    <input type="file" id="gJoin" accept="${FILE_ACCEPT}">
    ${pasteBox('gPaste', 'gPasteBtn', 'Unirme con el texto')}</details>`;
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
  const s = S, partner = partnerOf(s), me = s.members.find((m) => m.id === s.meId), bal = balance(s), st = periodStats(s, range());
  const tone = bal > 0 ? 'pos' : bal < 0 ? 'neg' : 'zero';
  const paidTotal = st.paidMe + st.paidPartner, pctMe = paidTotal > 0 ? Math.round((st.paidMe / paidTotal) * 100) : 50;
  const head = bal > 0 ? `${esc(partner.name)} te debe` : bal < 0 ? `Le debes a ${esc(partner.name)}` : 'Estáis en paz';
  const invite = joined() ? '' : `<section class="card set invite">${h2(`Falta que entre ${esc(partner.name)}`, 'Envíale el enlace. Solo tiene que abrirlo y entrar con su cuenta. Este aviso desaparece cuando se una.')}${inviteButtons()}</section>`;
  const pays = settlements(s);
  return `${invite}<section class="card saldo ${tone}"><div class="duo">${avatar(me.name, 54, true)}<span class="duo-line" aria-hidden="true"></span>${avatar(partner.name, 54, true)}</div>
      ${h2('Saldo total', 'Quién debe a quién con todos los gastos compartidos. «Liquidar» registra un pago, de todo o de una parte.')}<div class="big ${tone}">${eur(Math.abs(bal))}</div><div class="state ${bal === 0 ? 'ok' : 'warn'}">${head}</div>
      <div class="row"><button class="btn" id="gAddExp">${icon('plus')}Añadir gasto</button>${bal !== 0 ? '<button class="btn primary" id="gSettle">Liquidar</button>' : ''}</div></section>
    <section class="card">${h2('Pagos liquidados', 'Cada pago queda guardado con fecha, quién pagó, cuánto, quién lo registró y lo que quedó pendiente. Tócalo para corregirlo.')}
      ${pays.length ? pays.slice(0, 5).map(payRow).join('') : '<p class="small mut">Aún no hay ningún pago registrado.</p>'}
      ${pays.length > 5 ? `<p class="small mut">Y ${pays.length - 5} más en Movimientos y en el Excel.</p>` : ''}
      <div class="row"><button class="btn wide" data-histxl>${icon('file')}Excel del historial</button></div></section>
    ${periodBar()}
    <section class="card">${h2(esc(title()), 'Totales del periodo elegido. «Tu parte» es lo que te corresponde pagar según el reparto de cada gasto.')}
      <div class="kpis" style="margin-top:0">
        <div class="kpi"><span>Gastado en total</span><b>${eur(st.total)}</b></div>
        <div class="kpi"><span>Tu parte</span><b>${eur(st.myShare)}</b></div>
        <div class="kpi"><span>Pagaste tú</span><b>${eur(st.paidMe)}</b></div>
        <div class="kpi"><span>Pagó ${esc(partner.name)}</span><b>${eur(st.paidPartner)}</b></div>
      </div>${paidTotal > 0 ? `<div class="split" role="img" aria-label="Reparto de lo pagado"><i style="width:${pctMe}%"></i></div><div class="split-leg"><span>${esc(me.name)} · ${pctMe}%</span><span>${esc(partner.name)} · ${100 - pctMe}%</span></div>` : ''}<div class="small mut" style="margin-top:10px">${st.count} gasto(s) en el periodo</div></section>`;
}

const fmtStamp = (ms) => new Date(ms).toLocaleString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const payTitle = (e) => (e.payerId === S.meId ? `Pagaste a ${esc(partnerOf(S).name)}` : `${esc(nameOf(S, e.payerId))} te pagó`);

function payRow({ entry: e, debtBefore, rest }) {
  const bits = [esc(fmtDay(e.date)), esc(e.method), esc(e.note)].filter(Boolean).join(' · ');
  const debtLine = debtBefore ? `Se debía ${eur(debtBefore)} · ${rest ? `quedó ${eur(rest)}` : 'quedó saldado'}` : '';
  const log = e.by ? `Registrado por ${esc(nameOf(S, e.by))}${e.at ? ` el ${fmtStamp(e.at)}` : ''}` : '';
  return `<button class="item" data-sid="${esc(e.id)}"><span><span><span class="t">${payTitle(e)}</span><small>${[bits, debtLine, log].filter(Boolean).join('<br>')}</small></span></span><b>${eur(e.amount)}</b></button>`;
}

function listView() {
  const list = periodEntries(S, range());
  const body = list.length ? list.map((e) => {
    const who = nameOf(S, e.payerId);
    const sub = e.settle ? `${payTitle(e)}${e.method ? ` · ${esc(e.method)}` : ''}${e.by ? ` · registró ${esc(nameOf(S, e.by))}` : ''}` : `${esc(e.category)} · pagó ${esc(who)}${e.payerPct !== 50 ? ` (${e.payerPct}% suyo)` : ''}`;
    const lead = e.photoId ? `<img class="thumb" alt="" data-photo="${esc(e.photoId)}">` : avatar(e.place || e.category);
    return `<div class="swipe" data-del-sid="${esc(e.id)}"><span class="swipe-bg">${icon('trash')}Borrar</span><button class="item" data-sid="${esc(e.id)}"><span>${lead}<span><span class="t">${esc(e.place || (e.settle ? 'Liquidación' : e.category))}</span><small>${fmtDay(e.date)} · ${sub}</small></span></span><b>${eur(e.amount)}</b></button></div>`;
  }).join('') : `<div class="empty">${icon('receipt')}<h3>Sin movimientos</h3><p>No hay gastos en este periodo.<br>Pulsa + para añadir el primero.</p></div>`;
  return `${periodBar()}<p class="hint">Toca un movimiento para editarlo · desliza a la izquierda para borrarlo</p>${body}
    <div class="row"><button class="btn wide" data-histxl>${icon('file')}Excel del historial completo</button></div>`;
}

function ajustesView() {
  const p = partnerOf(S), me = S.members.find((m) => m.id === S.meId);
  return `${acct.accountCard()}<section class="card set">${h2('Nombres', 'Tu nombre lo ve tu pareja tal cual lo escribas.')}
      <label>Tu nombre<input id="aMe" maxlength="30" value="${esc(me.name)}"></label>
      <label>Tu pareja<input id="aPartner" maxlength="30" value="${esc(p.name)}"></label></section>
    <section class="card set">${h2('Invitar a tu pareja', 'Envía el enlace: al abrirlo y entrar con su cuenta queda unida. En un móvil nuevo basta con entrar con la misma cuenta.')}${inviteButtons()}</section>
    <section class="card set">${h2('Sincronización', 'Cada gasto compartido se guarda en la nube y se actualiza en los dos móviles. El código solo hace falta si usáis la app sin cuenta: guárdalo y no lo compartas con nadie más. Las fotos de tickets no se suben.')}
      <div class="small" id="syncState" role="status">${esc(syncLabel())}</div>
      <label>Código del grupo<input id="aCode" readonly value="${esc(S.groupId)}"></label>
      <div class="row"><button class="btn" id="aCopyCode">Copiar código</button></div>
      <div class="row"><button class="btn wide" data-histxl>${icon('file')}Excel del historial completo</button></div></section>
    <details class="card adv"><summary>Avanzado: copia manual sin Firebase</summary>
      <p class="small mut">Por si algún día cambia el servidor o no hay conexión. Con la sincronización activa no hace falta.</p>
      <h2>Enviar a tu pareja (todo)</h2>
      <label class="check"><input type="checkbox" id="gPhotos" checked> Incluir fotos de tickets</label>
      <div class="row"><button class="btn primary" id="gExpJson">${icon('share')}Enviar para fusionar</button></div>
      <div class="row"><button class="btn" id="gExpCsv">CSV (Excel)</button><button class="btn" id="gExpCopy">Copiar texto</button></div>
      <h2 style="margin-top:20px">Recibir de tu pareja</h2>
      <input type="file" id="aImport" accept="${FILE_ACCEPT}">
      ${pasteBox('aPaste', 'aPasteBtn', 'Fusionar texto pegado')}</details>
    <section class="card set">${h2('Lectura de tickets', 'Al añadir una foto de un ticket, la app intenta leer importe, fecha y local y rellena el formulario para que lo revises. La foto se lee en tu móvil y no se envía a ningún sitio. La primera vez descarga el lector (unos 7 MB) y necesita conexión. Es una ayuda: a veces se equivoca.')}
      <label class="check"><input type="checkbox" id="aAuto" ${autoReadOn() ? 'checked' : ''}> Leer automáticamente al añadir la foto</label></section>
    <section class="card set">${h2('Zona de riesgo', 'Borra los gastos compartidos de ESTE móvil (no los de tu pareja). Exporta antes si quieres conservarlos.')}
      <button class="btn danger" id="aLeave" style="width:100%">Salir del grupo y borrar</button></section>
    <p class="ver">Versión ${APP_VERSION} · <button class="link upd" type="button">Actualizar app</button></p><p class="credit">Diseñado por Priyank Patel</p>`;
}

export function view(tab) {
  if (!hasGroup()) return setupView();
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

  if (!hasGroup()) {
    loadMine();
    $('#gCreate').onclick = () => {
      S = createGroup($('#gMe').value, $('#gPartner').value);
      save(); rerender(); ensureSync();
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
    if ($('#gSettle')) $('#gSettle').onclick = openSettle;
  }
  if (tab === 'ajustes') {
    const rename = () => {
      const me = S.members.find((m) => m.id === S.meId), p = partnerOf(S);
      me.name = $('#aMe').value.trim().slice(0, 30) || me.name;
      p.name = $('#aPartner').value.trim().slice(0, 30) || p.name;
      save();
    };
    for (const id of ['aMe', 'aPartner']) { $(`#${id}`).addEventListener('input', rename); $(`#${id}`).addEventListener('change', rename); }
    $('#gExpJson').onclick = exportJson;
    $('#gExpCsv').onclick = exportCsv;
    $('#gExpCopy').onclick = exportCopy;
    acct.bindAccount();
    $('#aCopyCode').onclick = async () => toast(await copyText(S.groupId) ? 'Código copiado' : 'No se pudo copiar: selecciónalo y cópialo a mano');
    $('#aImport').onchange = (e) => importFile(e);
    $('#aPasteBtn').onclick = () => importText($('#aPaste').value);
    $('#aAuto').onchange = (e) => setAutoRead(e.target.checked);
    $('#aLeave').onclick = async () => {
      if (prompt('Se borrarán los gastos compartidos de este móvil. Escribe BORRAR para confirmar') !== 'BORRAR') return;
      for (const e of S.entries) if (e.photoId) await delPhoto(e.photoId).catch(() => {});
      markLeft(S.groupId);
      S = defaultShared(); save(); ensureSync(); rerender(); toast('Grupo borrado de este móvil');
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

const cleanMembers = (ms) => (Array.isArray(ms) ? ms : []).map((m) => ({ id: String(m?.id || ''), name: String(m?.name || '').slice(0, 30) || '?' }));

function adopt(groupId, g, meId, key = '') {
  const members = cleanMembers(g.members);
  const me = members.find((m) => m.id === meId), name = acct.getProfile()?.name;
  if (me && name) me.name = name.slice(0, 30);
  S = validateShared({ ...defaultShared(), groupId, inviteKey: g.inviteKey || key, members, meId });
  setLeft(leftGroups().filter((x) => x !== groupId));
  setPending('');
  save(); ensureSync(); goShared(); rerender();
  toast('¡Dentro! Ya compartís los gastos.', null, null, 8000);
}

let joining = false;
async function processInvite() {
  const inv = parseInvite(pendingInvite());
  if (!inv || joining || acct.locked()) return;
  joining = true;
  try {
    if (hasGroup() && S.groupId === inv.groupId) { setPending(''); goShared(); return toast('Ya estás en este grupo'); }
    if (inv.key && !acct.hasAccount()) { goShared(); return toast('Para unirte necesitas una cuenta.', 'Crear cuenta', () => acct.startLogin('signup'), 10000); }
    if (inv.key && !acct.getUser()) return;                        // se reintenta cuando la sesión esté lista
    if (hasGroup() && !(await confirmSheet({ title: 'Cambiar de grupo', text: 'Este móvil ya tiene un grupo compartido. ¿Cambiar al de la invitación? Los gastos subidos a la nube no se pierden.', ok: 'Cambiar' }))) { setPending(''); return; }
    const uidNow = acct.getUser()?.uid;
    let g = null;
    try { g = await sync.fetchGroup(inv.groupId); }
    catch (err) { if (err?.code !== 'permission-denied') throw err; }       // privado y aún no soy miembro
    if ((!g || (Array.isArray(g.uids) && !g.uids.includes(uidNow))) && inv.key && uidNow) {
      await sync.joinWithKey(inv.groupId, uidNow, inv.key);
      g = await sync.fetchGroup(inv.groupId);
    }
    const members = cleanMembers(g?.members);
    if (members.length !== 2 || members.some((m) => !m.id)) { setPending(''); goShared(); return toast('Ese grupo no existe o la invitación está incompleta', null, null, 8000); }
    if (Array.isArray(g.uids)) return adopt(inv.groupId, g, memberFor(g, uidNow), inv.key);
    chooseWho(inv.groupId, g, members);                            // grupo sin cuentas: preguntar quién eres
  } catch (err) {
    goShared();
    toast(err?.code === 'permission-denied' ? 'La invitación no vale (grupo completo o enlace antiguo). Pide un enlace nuevo.' : 'No se pudo unir (¿hay conexión?). Pulsa «Unirme» para reintentar.', null, null, 10000);
  } finally { joining = false; }
}

function chooseWho(groupId, g, members) {
  const d = document.createElement('dialog');
  d.className = 'sheet';
  d.innerHTML = `<div class="grab" aria-hidden="true"></div><h2>¿Quién eres?</h2>
    <div class="row">${[...members].sort((a) => (a.id === g.creator ? 1 : -1)).map((m) => `<button type="button" class="btn primary" data-who="${esc(m.id)}">Soy ${esc(m.name)}</button>`).join('')}</div>
    <div class="row"><button type="button" class="btn ghost" data-no>Cancelar</button></div>`;
  const close = () => { d.close(); d.remove(); };
  d.querySelector('[data-no]').onclick = () => { setPending(''); close(); rerender(); };
  d.querySelectorAll('[data-who]').forEach((b) => { b.onclick = () => { close(); adopt(groupId, g, b.dataset.who); }; });
  document.body.append(d);
  d.showModal();
}

/** Cuenta lista: aplica la invitación pendiente o recupera sola mi grupo (móvil nuevo). */
export async function onAccount() {
  if (pendingInvite()) return processInvite();
  if (hasGroup() || !acct.hasAccount() || !acct.getUser()) return;
  const list = await myGroups();
  if (list.length === 1 && !hasGroup()) adopt(list[0].id, list[0], memberFor(list[0], acct.getUser().uid));
}
async function myGroups() {
  try {
    const u = acct.getUser();
    if (!u) return [];
    const left = leftGroups();
    return (await sync.findMyGroups(u.uid)).filter((g) => !left.includes(g.id) && cleanMembers(g.members).length === 2);
  } catch { return []; }
}
async function loadMine() {
  if (!acct.hasAccount() || pendingInvite()) return;
  const list = await myGroups();
  const card = document.getElementById('gMine');
  if (!card || !list.length) return;
  card.hidden = false;
  card.innerHTML = `${h2('Tus grupos guardados')}${list.map((g) => `<div class="row"><button class="btn primary" data-mine="${esc(g.id)}">Recuperar: ${esc(cleanMembers(g.members).map((m) => m.name).join(' y '))}</button></div>`).join('')}`;
  card.querySelectorAll('[data-mine]').forEach((b) => {
    b.onclick = () => { const g = list.find((x) => x.id === b.dataset.mine); adopt(g.id, g, memberFor(g, acct.getUser().uid)); };
  });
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

function drawSettle() {
  const d = debt(S);
  if (!d) return;
  const v = parseAmount($('#lAmount').value);
  const half = Math.round(d.amount * 50) / 100;
  $('#lQuick').innerHTML = [[dec(d.amount), `Todo · ${eur(d.amount)}`, v === d.amount], [dec(half), `Mitad · ${eur(half)}`, v === half && v !== d.amount], ['', 'Otra cantidad', v !== d.amount && v !== half]]
    .map(([val, l, on]) => `<button type="button" class="chip${on ? ' on' : ''}" data-v="${val}" aria-pressed="${on}">${l}</button>`).join('');
  $('#lMethod').innerHTML = chips(PAY_METHODS.map((m) => [m, m]), payMethod);
  const rest = v === null ? null : Math.round((d.amount - v) * 100) / 100;
  $('#lRest').textContent = rest === null ? '' : rest < 0 ? 'Es más de lo que se debe' : rest === 0 ? 'Quedáis en paz ✓' : `Quedarán pendientes ${eur(rest)}`;
}

function openSettle() {
  const d = debt(S);
  if (!d) return toast('Estáis en paz: no hay nada que liquidar');
  payMethod = PAY_METHODS[0];
  $('#lDebt').textContent = d.from === S.meId ? `Le debes ${eur(d.amount)} a ${partnerOf(S).name}` : `${partnerOf(S).name} te debe ${eur(d.amount)}`;
  $('#lAmount').value = dec(d.amount);
  $('#lDate').value = localISO();
  $('#lNote').value = '';
  $('#lError').hidden = true;
  drawSettle();
  dlgL.showModal();
}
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
    const entry = makeSettlement(S, { amount: parseAmount($('#lAmount').value), date: $('#lDate').value, method: payMethod, note: $('#lNote').value });
    S.entries.push(entry);
    save(); dlgL.close(); rerender();
    const left = debt(S);
    toast(`Pago de ${eur(entry.amount)} registrado. ${left ? `Quedan ${eur(left.amount)}.` : 'Estáis en paz.'}`, 'Deshacer', () => quickDelete(entry.id), 8000);
  } catch (err) { const p = $('#lError'); p.textContent = err.message; p.hidden = false; }
});

async function exportHistory() {
  try {
    if (!S.entries.length) return toast('Aún no hay movimientos');
    toast('Preparando el Excel…', null, null, 2500);
    await loadSheetJS();
    const res = await deliver(`historial-compartido-${localISO()}.xlsx`, new Blob([historyXlsx(window.XLSX, S)], { type: XLSX_MIME }), XLSX_MIME);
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
    const joining = !hasGroup();
    if (joining) {
      const iAm = exp.members.find((m) => m.id !== exp.from);
      if (!confirm(`Te unes al grupo de ${exp.members.find((m) => m.id === exp.from).name} como "${iAm.name}". ¿Continuar?`)) return;
    }
    const { shared, stats } = applyImport(S, exp);
    S = shared; save();
    for (const [id, url] of Object.entries(exp.photos)) {
      if (!(await getPhoto(id))) await putPhoto(id, await dataURLToBlob(url)).catch(() => {});
    }
    rerender();
    toast(joining ? `Te uniste al grupo: ${stats.added} movimientos` : `Fusionado: ${stats.added} nuevos, ${stats.updated} actualizados, ${stats.skipped} ya estaban`, null, null, 8000);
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
    dateTouched: !!e, catTouched: !!e };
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
  $('#sSplit').innerHTML = chips([['half', 'Mitad y mitad'], ['other', `Todo para ${other}`], ['custom', 'Otro %']], f.splitKind);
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

const pick = (sel, key, after) => $(sel).addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-v]');
  if (!b) return;
  f[key] = b.dataset.v;
  if (after) after();
  drawForm();
});
pick('#sPayer', 'payerId');
pick('#sCats', 'cat', () => { f.catTouched = true; });
pick('#sSplit', 'splitKind', () => { f.pct = f.splitKind === 'half' ? 50 : f.splitKind === 'other' ? 0 : (Number($('#sPct').value) || 50); });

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
  const pct = f.settle ? 0 : f.splitKind === 'half' ? 50 : f.splitKind === 'other' ? 0 : Number($('#sPct').value);
  if (!Number.isInteger(pct) || pct < 0 || pct > 100) return fail('El % debe ser un número entero entre 0 y 100.');
  let photoId = f.removed ? '' : f.photoId || '';
  try {
    if (f.photo) { photoId = f.photo.id; await putPhoto(photoId, f.photo.blob); }
    else if (f.removed && f.photoId) await delPhoto(f.photoId).catch(() => {});
  } catch { toast('No se pudo guardar la foto; el gasto se guarda sin ella'); photoId = f.removed ? '' : f.photoId || ''; }
  const prev = editing ? find(editing) : null;
  const entry = { method: prev?.method || '', by: prev ? prev.by || '' : S.meId, delBy: '', at: prev ? prev.at || 0 : Date.now(), debtBefore: prev?.debtBefore || 0,
    id: editing || uid(), date, amount, place: f.settle ? '' : $('#sPlace').value.trim().slice(0, 60),
    category: f.settle ? 'Liquidación' : f.cat, note: f.settle ? prev?.note || '' : $('#sNote').value.trim().slice(0, 120),
    payerId: f.payerId, payerPct: pct, settle: f.settle, photoId, updated: Date.now(), deleted: false };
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

/** Lo que me ha costado de verdad este mes de los gastos compartidos (mi parte, sin liquidaciones). */
export function myMonthShare(y, m) {
  if (!hasGroup()) return 0;
  const mm = String(m).padStart(2, '0');
  const last = String(new Date(y, m, 0).getDate()).padStart(2, '0');
  return periodStats(S, { from: `${y}-${mm}-01`, to: `${y}-${mm}-${last}` }).myShare;
}

/** Movimientos compartidos ya registrados (para no duplicar al importar). */
export const sharedExisting = () => (hasGroup() ? S.entries.filter((e) => !e.deleted).map((e) => ({ date: e.date, amount: e.amount })) : []);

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
        payerId: S.meId, payerPct: 50, settle: false });
    } else {
      S.entries.push({ ...base, place: '', category: 'Liquidación', payerId: it.direction === 'in' ? partnerOf(S).id : S.meId, payerPct: 0, settle: true });
    }
  }
  save();
  return items.length;
}
