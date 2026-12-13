import { MONTHS, SPREADS, paymentShare, paymentWindow, mergeData, eur, round2, pad, uid, localISO, defaultData, parseAmount, parsePlan, monthSummary,
  savingsStats, goalTotals, parseMovementsCSV, applyMovements, renameCategory, deleteCategory, categoryUse, validateBackup, daysInMonth } from './core.js';
import { pushCard, bindPushCard } from './push.js';
import { buildBackup, parseBackup, describeBackup } from './backup.js';
import { putPhoto, getPhoto, blobToDataURL, dataURLToBlob } from './photos.js';
import { $, esc, dec, banner, toast, deliver, h2, icon, avatar, hueOf, confirmSheet, APP_VERSION, updateApp, autoReadOn, setAutoRead,
  setScanStatus, scanTicket, describeScan } from './ui.js';
import { loadSheetJS } from './ui.js';
import * as shared from './shared-ui.js';
import * as acct from './account-ui.js';
import { initSwipe } from './swipe.js';
import { initSheetDrag } from './sheetdrag.js';
import './manualview.js';
import './calc.js';
import './interes.js';
import * as lists from './lists-ui.js';
import { initDrawer, initModeSwipe } from './drawer.js';
import { showHelp } from './help.js';
import { addSnap, listSnaps, getSnap, lastSnapAt } from './snaps.js';
import * as imp from './import-ui.js';
import { PERIODS, XLSX_MIME, periodBounds, allDates, buildMovements, buildSummary, periodCSV, toXlsx } from './exportxl.js';

const KEY = 'gastos.v1';          // misma clave: validateBackup migra los datos antiguos
const DEFAULT_CATS = ['Vivienda', 'Suministros', 'Transporte', 'Alimentación', 'Seguros e impuestos',
  'Personal', 'Ocio', 'Salud', 'Otros'];
const spreadLabel = (n) => (n === 1 ? 'Solo ese mes' : `En ${n} meses`);

let data = load();
let tab = 'mes';
const t0 = new Date();
let cur = { y: t0.getFullYear(), m: t0.getMonth() + 1 };
let mode = 'expense';                 // expense | income | goal (formulario)
let editing = null;                   // id del elemento que se edita
let chosen = '';                      // categoría u objetivo elegido en el formulario
let touched = { date: false, cat: false };
let scanToken = 0;
let payEditing = null, payCat = '', paySpread = 6, payDir = 'after', payCustom = false;

// ---------- persistencia ----------
function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const d = validateBackup(parsed);
      if (parsed.version !== d.version) localStorage.setItem(KEY, JSON.stringify(d));   // guarda la migración v1 -> v2
      return d;
    }
  } catch {
    try { if (raw) localStorage.setItem(`${KEY}.corrupt`, raw); } catch { /* nada */ }
    queueMicrotask(() => banner('Los datos guardados estaban dañados: se guardó una copia aparte (gastos.v1.corrupt).'));
  }
  return defaultData();
}
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); }
  catch { banner('No se puede guardar en este navegador (modo privado o sin espacio). Exporta una copia en Ajustes.'); }
}
function save() { persist(); acct.touch(); }                  // cada cambio también se copia a la nube de la cuenta
try { navigator.storage?.persist?.(); } catch { /* opcional */ }

const catNames = () => {
  const names = new Set(data.categories.map((c) => c.name));
  data.expenses.forEach((e) => names.add(e.category));
  data.payments.forEach((p) => names.add(p.category));
  if (names.size === 0) DEFAULT_CATS.forEach((n) => names.add(n));
  return [...names];
};
const monthLabel = (y, m) => `${MONTHS[m - 1].slice(0, 3)} ${y}`;
const inCurrentMonth = () => cur.y === t0.getFullYear() && cur.m === t0.getMonth() + 1;

// ---------- vistas ----------
// Último modo usado (la pantalla de inicio solo sale la primera vez). El selector de arriba cambia de modo con un toque.
let appMode = (() => { try { const m = localStorage.getItem('gastos.mode'); return m === 'ind' || m === 'shared' ? m : 'choose'; } catch { return 'choose'; } })();
const tabByMode = { ind: 'mes', shared: 'mes' };      // cada modo recuerda su pestaña
function setNews(v) { const d = $('#newDot'); if (d) d.hidden = !v; }
window.addEventListener('gastos:news', () => { if (appMode !== 'shared') setNews(true); });

/** LED de estado junto al modo: verde en línea y sincronizado, ámbar sincronizando, rojo sin conexión o error, gris solo local. */
function updateLed() {
  const el = $('#led');
  if (!el) return;
  const online = navigator.onLine !== false;
  const sts = [];
  if (acct.hasAccount()) sts.push(acct.cloudStatus());
  if (appMode === 'shared' && shared.hasGroup()) sts.push(shared.getSyncStatus());
  const ls = lists.syncStatus();
  if (ls) sts.push(ls);
  let cls = 'grey', txt = online ? 'Solo en este móvil' : 'Sin conexión';
  if (sts.length) {
    if (!online) { cls = 'red'; txt = 'Sin conexión'; }
    else if (sts.includes('error')) { cls = 'red'; txt = 'Error de sync'; }
    else if (sts.includes('paused')) { cls = 'amber'; txt = 'Sync en pausa'; }
    else if (sts.every((x) => x === 'ok')) { cls = 'green'; txt = 'En línea'; }
    else { cls = 'amber'; txt = 'Sincronizando'; }
  }
  el.className = `led-pill ${cls}`;
  el.querySelector('.led-txt').textContent = txt;
  const dl = $('#drLed');
  if (dl) { dl.className = `led-pill ${cls}`; dl.querySelector('.led-txt').textContent = { green: 'En línea · todo guardado', amber: 'Sincronizando…', red: 'Sin conexión o error', grey: 'Solo en este móvil' }[cls]; }
  el.title = { green: 'Todo guardado en la nube', amber: 'Sincronizando con la nube… (o en pausa hoy por el límite diario)', red: 'Sin conexión o error: se enviará al volver', grey: 'Los datos están solo en este móvil' }[cls];
}
window.addEventListener('gastos:status', updateLed);
window.addEventListener('online', updateLed);
window.addEventListener('offline', updateLed);

// Primera vez: guía rápida de bienvenida (después queda siempre en el botón ⓘ)
function maybeTour() {
  try { if (localStorage.getItem('gastos.tour')) return; localStorage.setItem('gastos.tour', '1'); } catch { return; }
  setTimeout(() => showHelp({ mode: appMode, tab, welcome: true }), 700);
}

function render() {
  const locked = acct.locked();                               // sin cuenta ni "usar sin cuenta": solo se ve el acceso
  $('#login').hidden = !locked;
  const choosing = appMode === 'choose' || locked;
  $('#chooser').hidden = !(appMode === 'choose' && !locked);
  if (appMode === 'choose' && !locked) acct.drawChooserAccount();
  for (const sel of ['.top', '.modebar', 'main', '.tabs']) document.querySelector(sel).hidden = choosing;
  if (choosing) { $('#fab').hidden = true; return; }
  maybeTour();
  lists.ensureSync();
  const sh = appMode === 'shared';
  const gastos = tab === 'mes' || tab === 'hist';
  document.body.dataset.app = appMode; document.documentElement.dataset.app = appMode;   // fondo con tono del modo: azul individual, verde compartido
  document.body.dataset.tab = tab;
  document.querySelector('.top').hidden = sh || !gastos;       // el compartido tiene su propia cabecera; Listas, Calculadoras y Perfil no llevan mes
  document.querySelectorAll('.modeseg [data-appmode]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.appmode === appMode)));
  if (sh) setNews(false);
  $('#monthTitle').textContent = sh ? shared.title() : `${MONTHS[cur.m - 1]} ${cur.y}`;
  document.querySelectorAll('.tabs button[data-tab]').forEach((b) => {
    const on = b.dataset.tab === tab || (b.dataset.tab === 'mes' && gastos);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  $('#fab').hidden = tab === 'ajustes' || tab === 'calc' || (sh && gastos && (!shared.hasGroup() || shared.isAdding()));
  $('#fab').setAttribute('aria-label', tab === 'listas' ? 'Nueva lista' : 'Añadir gasto');
  // Mientras escribes en «Añadir a…» del inicio, un cambio que llega de la nube no te quita lo escrito
  const act = document.activeElement?.closest?.('.li-add') ? { v: document.activeElement.value } : null;
  if (tab === 'calc' || tab === 'listas') {
    $('#view').innerHTML = tab === 'calc' ? viewCalc() : lists.view();
    updateLed();
    return;
  }
  if (sh) {
    const sub = shared.hasGroup() && !shared.isAdding() && gastos ? subSeg({ mes: 'Saldo', hist: 'Movimientos' }) : '';
    $('#view').innerHTML = sub + shared.view(tab) + (tab === 'mes' && shared.hasGroup() && !shared.isAdding() ? lists.homeCard() : '');
    shared.afterRender(tab);
    restoreAdd(act);
    return;
  }
  $('#view').innerHTML = tab === 'mes' ? subSeg({ mes: 'Resumen', hist: 'Historial' }) + viewMes() : tab === 'hist' ? subSeg({ mes: 'Resumen', hist: 'Historial' }) + viewHist() : viewAjustes();
  restoreAdd(act);
  updateLed();
  document.querySelector('[data-goajustes]')?.addEventListener('click', () => document.querySelector('.tabs [data-tab=ajustes]').click());
  if (tab === 'ajustes') bindAjustes();
}

const subSeg = (labels) => `<div class="seg subseg" role="tablist">${Object.entries(labels).map(([t, l]) => `<button type="button" role="tab" data-sub="${t}" aria-selected="${tab === t}">${l}</button>`).join('')}</div>`;
function restoreAdd(act) {
  if (!act) return;
  const i = document.querySelector('.li-add input');
  if (i) { i.value = act.v; i.focus(); }
}

function viewCalc() {
  return `<div class="lv-head"><h1>Calculadoras</h1></div>
    <button type="button" class="ctool" data-calc><span class="ct-ic">${icon('calc')}</span><span><b>Calculadora</b><small>Sumas, restas, porcentajes… Copia el resultado para tus gastos.</small></span></button>
    <button type="button" class="ctool" data-interes><span class="ct-ic alt">${icon('trend')}</span><span><b>Interés compuesto</b><small>Cuánto crece tu dinero: aportación mensual, años, inflación y objetivo.</small></span></button>`;
}

function savingsCard(s) {
  const st = savingsStats(data, localISO(), (y, m) => (data.includeShared ? shared.myMonthShare(y, m) : 0));
  let avg;
  if (st.ready) {
    avg = `<div class="big" style="font-size:26px">${eur(st.avg)}</div><div class="small mut">al mes, media de ${st.count} ${st.count === 1 ? 'mes completo' : 'meses completos'}</div>`;
  } else if (st.reason === 'income') {
    avg = '<div class="small mut">Pon tu ingreso mensual en <b>Ajustes</b> para calcular el ahorro.</div>';
  } else {
    avg = '<div class="small mut">Se calcula cuando termine el primer mes completo con datos.</div>';
  }
  const last = st.months.slice(-6).reverse().map((x) => `<div class="mrow"><span>${monthLabel(x.y, x.m)}</span><b>${eur(x.saved)}</b></div>`).join('');
  return `<section class="card">${h2('Ahorro', 'Ahorro = ingresos menos gastos del mes. Invertir no cuenta como gastar. El promedio usa solo meses completos.')}
    <div class="kpis" style="margin-top:0">
      <div class="kpi"><span>Este mes (hasta hoy)</span><b>${data.income || s.extra ? eur(s.saved) : '-'}</b></div>
      <div class="kpi"><span>Ingresos del mes</span><b>${data.income || s.extra ? eur(s.income) : '-'}</b></div>
      ${s.invested ? `<div class="kpi"><span>Invertido este mes</span><b>${eur(s.invested)}</b></div>` : ''}
    </div>
    ${s.extra ? `<div class="small mut" style="margin-top:6px">incluye ${eur(s.extra)} de ingresos extra</div>` : ''}
    <h2 style="margin-top:18px">Promedio mensual</h2>${avg}${last ? `<div style="margin-top:10px">${last}</div>` : ''}</section>`;
}

function goalsCard() {
  const goals = goalTotals(data);
  if (!goals.length) return '';
  const rows = goals.map((g) => {
    const p = g.target > 0 ? Math.min(100, g.pct * 100) : 0;
    return `<div class="cat"><div class="row1">${avatar(g.name)}<div class="meta"><div class="head"><span>${esc(g.name)}</span><span class="num">${eur(g.total)}${g.target > 0 ? ` <span class="mut">/ ${eur(g.target)}</span>` : ''}</span></div>
      ${g.target > 0 ? `<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p)}" aria-label="${esc(g.name)}"><i style="width:${p}%"></i></div>` : ''}</div></div></div>`;
  }).join('');
  return `<section class="card">${h2('Objetivos de ahorro', 'Dinero que apartas para un objetivo (un viaje, por ejemplo). Añade aportaciones con el botón + y fija la meta en Ajustes.')}${rows}</section>`;
}

const idxLabel = (i) => monthLabel(Math.floor(i / 12), (i % 12) + 1);

/** Grandes gastos: cuándo se pagó, cuántas cuotas y de qué mes a qué mes, con el importe de la cuota de este mes. */
function bigCard() {
  const all = data.payments.map((p) => ({ p, w: paymentWindow(p, cur.y, cur.m), share: paymentShare(p, cur.y, cur.m) }));
  const active = all.filter((x) => x.share > 0);
  const row = ({ p, w, share }) => {
    const after = p.dir === 'after';
    const paid = `${after ? 'Pagado' : 'Se paga'} en <b>${idxLabel(w.payIdx)}</b> · total ${eur(p.amount)}`;
    let plan, right, bar = '';
    if (w.state === 'active') {
      plan = `Cuota <b>${w.k} de ${w.n}</b> · de ${idxLabel(w.start)} a ${idxLabel(w.end)}`;
      right = `<b>${eur(share)}<small>/mes</small></b>`;
      bar = `<span class="pbar" aria-hidden="true"><i style="width:${Math.round((w.k / w.n) * 100)}%"></i></span>`;
    } else {
      plan = `${w.state === 'future' ? 'Empieza en' : 'Terminó en'} ${idxLabel(w.state === 'future' ? w.start : w.end)} · ${w.n === 1 ? 'un solo mes' : `${w.n} cuotas de ${eur(p.amount / w.n)}`}`;
      right = `<b>${eur(p.amount)}</b>`;
    }
    return `<button class="item big" data-pay="${esc(p.id)}"><span>${avatar(p.category)}<span><span class="t">${esc(p.name)}</span><small>${paid}</small><small>${plan}${p.repeat ? ' · cada año' : ''}</small>${bar}</span></span>${right}</button>`;
  };
  const sum = active.reduce((a, x) => a + x.share, 0);
  const lead = active.length
    ? `<p class="bigsum">Este mes cuentan <b>${eur(sum)}</b> de grandes gastos <span class="mut">(${active.length})</span>.</p>`
    : '<p class="small mut" style="margin:0 0 6px">Ningún gran gasto cuenta en este mes.</p>';
  return `<section class="card">${h2('Grandes gastos', 'Un pago grande (seguro, vacaciones, un electrodoméstico…) repartido en cuotas mensuales para no notar el golpe. Cada fila dice en qué mes se paga, cuántas cuotas son y de qué mes a qué mes. «Pagado»: ya lo pagaste y lo cuentas en cuotas desde ese mes. «Se paga»: lo vas apartando los meses anteriores al pago. Toca uno para editarlo o borrarlo.')}
    ${lead}${active.map(row).join('')}
    <div class="row"><button class="btn primary" data-act="addpay">${icon('plus')}Añadir gran gasto</button></div>
    ${all.length > active.length ? `<details class="adv" style="margin-top:12px"><summary>Ver todos (${all.length})</summary>${all.map(row).join('')}</details>` : ''}</section>`;
}

let homeTile = '', homeAllCats = false;   // inicio: botón abierto (ahorro/obj/big) y «Ver todas» las categorías
function viewMes() {
  const shareNow = data.includeShared ? shared.myMonthShare(cur.y, cur.m) : 0;
  const s = monthSummary(data, cur.y, cur.m, localISO(), { extra: shareNow > 0 ? [{ name: 'Compartido (mi parte)', amount: shareNow }] : [] });
  const isCur = inCurrentMonth();
  const dim = daysInMonth(cur.y, cur.m);
  let state = '', cls = 'ok';
  if (s.budget > 0) {
    const expected = isCur ? s.budget * (t0.getDate() / dim) : s.budget;
    if (s.spent > s.budget) { state = `Presupuesto superado en ${eur(s.spent - s.budget)}`; cls = 'bad'; }
    else if (isCur && s.spent > expected) { state = `Por encima del ritmo (+${eur(s.spent - expected)})`; cls = 'warn'; }
    else { state = isCur ? 'Dentro del ritmo' : 'Dentro del presupuesto'; }
  }
  // Barra de categorías: un tramo por categoría con gasto (su color es el de su icono)
  const spentRows = s.rows.filter((r) => r.spent > 0).sort((a, b) => b.spent - a.spent);
  const pm = cur.m === 1 ? { y: cur.y - 1, m: 12 } : { y: cur.y, m: cur.m - 1 };
  const prevSpent = monthSummary(data, pm.y, pm.m, localISO(), { extra: [] }).spent;
  const barPct = s.budget > 0 ? Math.min(100, (s.spent / s.budget) * 100) : 0;
  const onboarding = data.categories.length === 0 && data.payments.length === 0
    ? `<div class="card start">${h2('Empieza aquí')}<ol class="steps"><li><b>Apunta un gasto</b> con el botón <b>+</b>.</li><li><b>Pon tu sueldo y presupuestos</b> en Ajustes (o importa tu Excel).</li><li><b>¿Compartes gastos?</b> Toca <b>Compartido</b> arriba y crea un grupo.</li></ol><div class="row"><button type="button" class="btn primary wide" data-goajustes>Ir a Ajustes</button></div></div>` : '';
  const rows = s.rows.map((r) => {
    const p = r.budget > 0 ? Math.min(100, (r.spent / r.budget) * 100) : (r.spent > 0 ? 100 : 0);
    const bc = r.over ? 'bad' : r.pct >= 0.85 ? 'warn' : '';
    const note = r.extra ? '<span class="mut small">tu parte de los gastos compartidos</span>' : r.over ? `<span class="state bad">▲ superado en ${eur(r.spent - r.budget)}</span>`
      : `<span class="mut small">queda ${eur(r.remaining)}</span>`;
    const main = `<div class="row1">${avatar(r.name)}<div class="meta"><div class="head"><span>${esc(r.name)}</span><span class="num">${eur(r.spent)}${r.extra ? '' : ` <span class="mut">/ ${eur(r.budget)}</span>`}</span></div>
      ${r.extra ? '' : `<div class="bar ${bc}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p)}" aria-label="${esc(r.name)}"><i style="width:${p}%${bc ? '' : `;background:hsl(${hueOf(r.name)} 70% 52%)`}"></i></div>`}${note}</div></div>`;
    // Cada categoría con gasto: plegada (solo total); al tocar se despliega el detalle de cada gasto
    if (!r.extra && r.spent > 0) {
      const items = data.expenses.filter((e) => e.category === r.name && e.date.startsWith(`${cur.y}-${pad(cur.m)}`))
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
        .map((e) => `<div class="mrow"><span>${esc(e.date.slice(8, 10))}/${esc(e.date.slice(5, 7))} · ${esc(e.concept || 'Sin concepto')}</span><b>${eur(e.amount)}</b></div>`).join('');
      return `<details class="cat fold"><summary>${main}<span class="chev" aria-hidden="true"></span></summary><div class="fold-body">${items}</div></details>`;
    }
    return `<div class="cat">${main}</div>`;
  }).join('');
  const recent = data.expenses.filter((e) => e.date.startsWith(`${cur.y}-${pad(cur.m)}`))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 3)
    .map((e) => `<button class="item" data-type="expense" data-id="${esc(e.id)}"><span>${avatar(e.category)}<span><span class="t">${esc(e.concept || e.category)}</span><small>${esc(new Date(`${e.date}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }))} · ${esc(e.category)}</small></span></span><b>-${eur(e.amount)}</b></button>`).join('');
  // Color de cada categoría: su posición en Ajustes (sigue a la categoría, no al ranking). Paleta validada para daltonismo.
  const slotOf = (name) => { const i = data.categories.findIndex((c) => c.name === name); return i >= 0 && i < 7 ? `var(--cs${i + 1})` : 'var(--cs0)'; };
  const top = spentRows.slice(0, 3).map((r) => {
    const p = r.budget > 0 ? Math.min(100, (r.spent / r.budget) * 100) : 0;
    const over = !r.extra && r.budget > 0 && r.spent > r.budget;
    const sub = r.extra ? 'Tu parte de los gastos compartidos' : r.budget > 0 ? (over ? `▲ ${Math.round((r.spent / r.budget) * 100)} % de ${eur(r.budget)} · superado` : `${Math.round((r.spent / r.budget) * 100)} % de ${eur(r.budget)}`) : 'Sin presupuesto';
    return `<div class="acrow"><i class="adot" style="background:${slotOf(r.name)}"></i><span class="an">${esc(r.name)}</span><span class="av num">${eur(r.spent)}</span>
      ${r.budget > 0 && !r.extra ? `<span class="abar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p)}" aria-label="${esc(r.name)}"><i style="width:${p}%;background:${over ? 'var(--st-bad)' : slotOf(r.name)}"></i></span>` : ''}
      <span class="asub${over ? ' bad' : ''}">${esc(sub)}</span></div>`;
  }).join('');
  const R = 38, C = 2 * Math.PI * R, ringP = s.budget > 0 ? Math.min(1, s.spent / s.budget) : 0;
  const pillIcon = cls === 'bad' ? '▲' : cls === 'warn' ? '⚠︎' : '✓';
  const goalsN = goalTotals(data).length;
  const bigN = data.payments.filter((x) => paymentShare(x, cur.y, cur.m) > 0).length;
  const tile = (k, emo, label, val) => `<button type="button" class="atile${homeTile === k ? ' on' : ''}" data-tile="${k}" aria-expanded="${homeTile === k}"><span class="ati">${emo}</span><small>${label}</small><b class="num">${val}</b></button>`;
  const tileBody = homeTile === 'ahorro' ? savingsCard(s) : homeTile === 'obj' ? (goalsCard() || `<section class="card"><p class="small mut" style="margin:0">Aún no tienes objetivos. Créalos en <b>Perfil</b>.</p></section>`) : homeTile === 'big' ? bigCard() : '';
  return `${onboarding}
  <section class="card ahero" aria-label="Resumen del mes">
    <div class="ah-row">
      <div class="ah-l"><div class="ah-lab">Gastado este mes <button type="button" class="ah-i" data-ghelp aria-label="Qué significa">i</button></div>
        <div class="ah-big num">${eur(s.spent)}</div>
        <div class="ah-of num">${s.budget > 0 ? `de ${eur(s.budget)} de presupuesto` : 'Pon un presupuesto en Perfil para ver lo que te queda'}</div></div>
      ${s.budget > 0 ? `<svg class="ah-ring ${cls}" viewBox="0 0 92 92" role="img" aria-label="${Math.round((s.spent / s.budget) * 100)} % del presupuesto"><circle cx="46" cy="46" r="${R}" class="tr"/><circle cx="46" cy="46" r="${R}" class="pr" stroke-dasharray="${(ringP * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 46 46)"/><text x="46" y="52" text-anchor="middle">${Math.round((s.spent / s.budget) * 100)}%</text></svg>` : ''}
    </div>
    ${s.budget > 0 ? `<span class="ah-pill ${cls}">${pillIcon} ${esc(state)}</span>` : ''}
    <div class="ah-stats">
      <div><span>Te quedan</span><b class="num">${s.budget > 0 ? eur(s.remaining) : '-'}</b></div>
      <div><span>Al día</span><b class="num">${s.daysLeft > 0 ? eur(s.daily) : '-'}</b></div>
      <div><span>Días</span><b class="num">${s.daysLeft}</b></div>
      <div><span>${data.income ? 'Libre' : 'Mes ant.'}</span><b class="num">${data.income ? eur(s.free) : eur(prevSpent)}</b></div>
    </div></section>
  <section class="card acats"><div class="ahead"><h2>Categorías</h2>${rows ? `<button type="button" class="link" data-allcats aria-expanded="${homeAllCats}">${homeAllCats ? 'Ver menos' : 'Ver todas'}</button>` : ''}</div>
    ${homeAllCats ? `<div class="gdetail open">${rows}</div>` : top || '<p class="small mut" style="margin:0">Aún no hay gastos este mes.</p>'}</section>
  ${lists.homeCard()}
  ${recent ? `<section class="card grecent"><div class="ahead"><h2>Últimos movimientos</h2><button type="button" class="link" data-sub="hist">Ver historial</button></div>${recent}</section>` : ''}
  <div class="atiles">${tile('ahorro', '💰', 'Ahorro', data.income || s.extra ? eur(s.saved) : '—')}${tile('obj', '🎯', 'Objetivos', goalsN ? `${goalsN} activo${goalsN === 1 ? '' : 's'}` : 'Ninguno')}${tile('big', '📅', 'Grandes gastos', bigN ? `${bigN} este mes` : 'Ninguno')}</div>
  ${tileBody}`;
}

function viewHist() {
  const prefix = `${cur.y}-${pad(cur.m)}`;
  const goalName = new Map(data.goals.map((g) => [g.id, g.name]));
  const list = [
    ...data.expenses.map((e) => ({ type: 'expense', tag: 'Gasto', id: e.id, date: e.date, title: e.concept || e.category, sub: e.category, amount: `-${eur(e.amount)}`, n: e.amount })),
    ...data.incomes.map((i) => ({ type: 'income', tag: 'Ingreso', id: i.id, date: i.date, title: i.concept || 'Ingreso extra', sub: 'Ingreso extra', amount: `+${eur(i.amount)}` })),
    ...data.contributions.map((c) => ({ type: 'goal', tag: 'Aportación', id: c.id, date: c.date, title: goalName.get(c.goalId) || 'Objetivo', sub: c.concept || 'Aportación', amount: eur(c.amount) })),
    ...data.investments.map((i) => ({ type: 'invest', tag: 'Inversión', id: i.id, date: i.date, title: i.concept || 'Inversión', sub: 'Inversión', amount: eur(i.amount) })),
  ].filter((x) => x.date.startsWith(prefix)).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const importBtn = `<button class="btn soft" data-act="import" style="width:100%;margin:8px 0 2px">${icon('file')}Importar extracto del banco (PDF)</button><p class="hint">Toca un movimiento para editarlo · desliza a la izquierda para borrarlo</p>`;
  if (!list.length) return `${importBtn}<div class="empty">${icon('receipt')}<h3>Sin movimientos</h3><p>No hay nada este mes.<br>Pulsa + para añadir el primero.</p></div>`;
  const dayTotal = new Map();
  for (const e of list) if (e.n) dayTotal.set(e.date, (dayTotal.get(e.date) || 0) + e.n);
  let html = importBtn, day = '';
  for (const e of list) {
    if (e.date !== day) {
      day = e.date;
      const tot = dayTotal.get(day);
      html += `<div class="day"><span>${esc(new Date(`${e.date}T12:00:00`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }))}</span>${tot ? `<b>-${eur(tot)}</b>` : ''}</div>`;
    }
    const del = e.type === 'invest' ? '' : ` data-del-type="${e.type}" data-del-id="${esc(e.id)}"`;
    html += `<div class="swipe"${del}><span class="swipe-bg">${icon('trash')}Borrar</span><button class="item" data-type="${e.type}" data-id="${esc(e.id)}"><span>${avatar(e.sub)}<span><span class="t">${esc(e.title)}</span><small><span class="tag">${e.tag}</span>${esc(e.sub)}</small></span></span><b>${e.amount}</b></button></div>`;
  }
  return html;
}

/** Copias automáticas en este móvil (una al día y otra antes de combinar o bajar cambios de la nube). */
function snapCard() {
  return `<section class="set" style="margin-top:12px">${h2('Copias automáticas en este móvil', 'La app guarda sola una copia diaria de tus datos y otra antes de combinar o bajar cambios de la nube. Si algo sale mal, restaura una desde aquí: antes se guarda una copia de lo actual, así que siempre puedes volver. Se conservan las últimas 10 y no salen de tu móvil.')}
    <div id="snapList" class="small mut">Cargando…</div>
    <div class="row"><button class="btn" id="snapNow">Crear copia ahora</button></div></section>`;
}
async function loadSnaps() {
  const box = $('#snapList');
  if (!box) return;
  const list = await listSnaps();
  box.innerHTML = list.length ? list.map((s) => `<div class="mrow"><span><b>${esc(new Date(s.at).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</b><br><small class="mut">${esc(s.reason)} · ${s.counts.expenses} gastos, ${s.counts.incomes} ingresos</small></span><button class="link" data-snap="${s.id}">Restaurar</button></div>`).join('')
    : 'Todavía no hay copias. Se crea una cada día.';
  box.querySelectorAll('[data-snap]').forEach((b) => { b.onclick = () => restoreSnap(Number(b.dataset.snap)); });
  const now = $('#snapNow');
  if (now) now.onclick = async () => { await addSnap(data, 'Copia manual'); toast('Copia creada'); loadSnaps(); };
}
async function restoreSnap(id) {
  const obj = await getSnap(id);
  if (!obj) return toast('No se pudo leer esa copia');
  const ok = await confirmSheet({ title: 'Restaurar copia', text: 'Se sustituyen tus datos actuales por los de esa copia. Antes se guarda una copia de lo actual, así que puedes volver.', ok: 'Restaurar' });
  if (!ok) return;
  await addSnap(data, 'Antes de restaurar');
  data = validateBackup(obj); save(); render(); toast('Copia restaurada');
}

function viewAjustes() {
  const account = acct.accountCard();
  const cats = data.categories.map((c, i) => `<div class="cat-edit">
    <input class="cname" data-cname="${i}" maxlength="40" aria-label="Nombre de la categoría" value="${esc(c.name)}">
    <input class="cbud" data-cat="${i}" inputmode="decimal" aria-label="Presupuesto mensual de ${esc(c.name)}" value="${dec(c.budget)}">
    <button class="icon-btn sm" data-delcat="${i}" aria-label="Borrar ${esc(c.name)}"><svg class="ic"><use href="#i-trash"/></svg></button></div>`).join('');
  const budgetTotal = round2(data.categories.reduce((a, c) => a + c.budget, 0));
  const goals = data.goals.map((g) => `<div class="budget-row"><span>${esc(g.name)} <button class="link" data-delgoal="${esc(g.id)}">quitar</button></span>
    <input data-goal="${esc(g.id)}" inputmode="decimal" aria-label="Meta de ${esc(g.name)}" placeholder="meta €" value="${g.target ? dec(g.target) : ''}"></div>`).join('');
  return `${account}${backupCard()}<section class="card set"><h2>Plan mensual</h2>
    <label>Sueldo / ingreso neto mensual (€)<input id="sIncome" inputmode="decimal" value="${data.income ? dec(data.income) : ''}"></label>
    <label>Inversión mensual (€) · se resta del libre<input id="sInvest" inputmode="decimal" value="${data.investment ? dec(data.investment) : ''}"></label>
    ${h2('Categorías y presupuesto mensual', 'Escribe encima del nombre para renombrar una categoría (se actualiza en todos sus gastos) o cambia su presupuesto. El icono de la papelera la borra: sus gastos se mueven a la categoría que elijas, no se pierde ninguno. Todo se guarda al escribir.', 'margin-top:18px')}${cats}
    ${data.categories.length ? `<div class="total-line"><span>Presupuesto total al mes</span><b>${eur(budgetTotal)}</b></div>` : ''}
    <div class="row"><input id="sNewCat" placeholder="Nueva categoría" maxlength="40"><button class="btn" id="sAddCat">Añadir</button></div></section>
  <section class="card set">${h2('Objetivos de ahorro', 'Por ejemplo "Viaje". Las aportaciones se añaden con el botón + (pestaña Aportación).')}
    ${goals}
    <div class="row"><input id="sNewGoal" placeholder="Nuevo objetivo (ej. Viaje)" maxlength="40"><button class="btn" id="sAddGoal">Añadir</button></div></section>
  <section class="card set">${h2('Ahorro medio', 'El promedio usa meses completos; el mes en curso no cuenta. Si dejas el campo vacío empieza solo en el primer mes con datos.')}
    <label>Contar desde (mes)<input id="sFrom" type="month" value="${esc(data.savingsFrom)}"></label></section>
  <section class="card set">${h2('Importar extracto del banco', 'Sube el PDF del extracto (por ahora, Trade Republic). La app lo lee en tu móvil, clasifica cada movimiento y tú revisas y corriges antes de importar. Recuerda tus cambios para la próxima vez y no duplica lo ya importado. Si el PDF es una imagen, usa lectura OCR (más lenta).')}
    <button class="btn primary" data-act="import" style="width:100%">${icon('file')}Importar extracto (PDF)</button></section>
  <section class="card set">${h2('Neto con tu pareja', 'Cuando pagas tú un gasto compartido, solo cuenta tu parte en tus gastos (el resto se lo debe tu pareja). Sus pagos por Bizum o transferencia no son ingresos: bajan lo que te debe en el modo Compartido.')}
    <label class="check"><input type="checkbox" id="sIncShared" ${data.includeShared ? 'checked' : ''}> Incluir mi parte de los gastos compartidos en mis gastos</label></section>
  <section class="card set">${h2('Lectura de tickets', 'Al añadir una foto de un ticket, la app intenta leer importe, fecha y local y rellena el formulario para que lo revises. La foto se lee en tu móvil y no se envía a ningún sitio. La primera vez descarga el lector (unos 7 MB) y necesita conexión. Es una ayuda: a veces se equivoca.')}
    <label class="check"><input type="checkbox" id="sAuto" ${autoReadOn() ? 'checked' : ''}> Leer automáticamente al añadir la foto (modo compartido)</label></section>
  ${shared.hasGroup() ? pushCard(h2) : ''}
  <section class="card set">${h2('Importar desde Excel', 'Lee la hoja "Gastos": los pagos de varias veces al año van a la media mensual; los de un solo pago anual pasan a "Grandes pagos" (repartidos según tu columna "Prorratear"); "Solo en el año" = pago de ese mes. El archivo se procesa en tu dispositivo. Importa solo archivos tuyos. Tus gastos registrados no se tocan.')}
    <input type="file" id="sXlsx" accept=".xlsx,.xlsm"></section>
  <section class="card set">${h2('Exportar a Excel por periodo', 'Elige Hoy, Semana, Mes, Año o Todo y descarga un Excel con dos hojas: <b>Movimientos</b> (fecha, tipo, categoría, concepto, importe; en lo compartido, quién pagó, local y tu parte) y <b>Resumen</b> (presupuesto frente a gasto real por categoría, ahorro e inversión). Los gastos, aportaciones e inversiones salen en negativo. También puedes bajarlo como CSV.')}
    <label>Periodo<select id="xPeriod">${Object.entries(PERIODS).map(([k, l]) => `<option value="${k}"${k === 'month' ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <label id="xMonthL">Mes<input type="month" id="xMonth" value="${localISO().slice(0, 7)}"></label>
    <label id="xYearL" hidden>Año<input type="number" id="xYear" min="2000" max="2100" value="${new Date().getFullYear()}" inputmode="numeric"></label>
    ${shared.hasGroup() ? '<label class="check" style="margin-top:12px"><input type="checkbox" id="xShared" checked> Incluir los gastos compartidos</label>' : ''}
    <div class="row"><button class="btn primary" id="xXlsx">${icon('file')}Excel (.xlsx)</button><button class="btn" id="xCsv">CSV</button></div></section>
  <details class="card adv"><summary>Más opciones: copias automáticas e importar CSV</summary>
    ${snapCard()}
    <label style="margin-top:14px">Importar movimientos desde un CSV<input type="file" id="sCsvIn" accept=".csv,text/csv,text/plain"></label></details>
  <section class="card set"><h2>Zona de riesgo</h2>
    <button class="btn danger" id="sWipe" style="width:100%">Borrar todos los datos</button></section>
  <p class="ver">Versión ${APP_VERSION} · <button class="link upd" type="button">Actualizar app</button></p><p class="credit">Diseñado por Priyank Patel</p>`;
}

function bindAjustes() {
  acct.bindAccount();
  loadSnaps();
  const num = (el) => { const t = el.value.trim(); if (t === '') return 0; const n = Number(t.replace(',', '.')); return Number.isFinite(n) && n >= 0 ? round2(n) : null; };
  // Los importes se guardan MIENTRAS se escribe (en iPhone un campo puede no avisar de su cambio al tocar otra pestaña).
  const bindNum = (el, apply) => {
    el.addEventListener('input', () => { const n = num(el); if (n !== null) { apply(n); save(); } });
    el.addEventListener('change', () => { if (num(el) === null) toast('Importe no válido'); });
  };
  bindNum($('#sIncome'), (n) => { data.income = n; });
  bindNum($('#sInvest'), (n) => { data.investment = n; });
  $('#sFrom').addEventListener('input', (e) => { data.savingsFrom = e.target.value; save(); });
  $('#sFrom').addEventListener('change', (e) => { data.savingsFrom = e.target.value; save(); });
  $('#sAuto').onchange = (e) => setAutoRead(e.target.checked);
  bindPushCard(toast);
  $('#sIncShared').onchange = (e) => { data.includeShared = e.target.checked; save(); };
  document.querySelectorAll('[data-cat]').forEach((el) => bindNum(el, (n) => { data.categories[Number(el.dataset.cat)].budget = n; }));
  document.querySelectorAll('[data-cname]').forEach((el) => {
    el.addEventListener('change', () => {
      const cat = data.categories[Number(el.dataset.cname)];
      const r = renameCategory(data, cat.name, el.value);
      if (!r.ok) { toast(r.error); el.value = cat.name; return; }
      if (r.changed) toast(`Renombrada (${r.changed} elementos actualizados)`);
      save();
    });
  });
  document.querySelectorAll('[data-delcat]').forEach((el) => { el.onclick = () => openDelCat(data.categories[Number(el.dataset.delcat)].name); });
  document.querySelectorAll('[data-goal]').forEach((el) => bindNum(el, (n) => { data.goals.find((g) => g.id === el.dataset.goal).target = n; }));
  document.querySelectorAll('[data-delgoal]').forEach((el) => {
    el.onclick = () => {
      const g = data.goals.find((x) => x.id === el.dataset.delgoal);
      const n = data.contributions.filter((c) => c.goalId === g.id).length;
      if (!confirm(`¿Quitar "${g.name}"${n ? ` y sus ${n} aportaciones` : ''}?`)) return;
      data.goals = data.goals.filter((x) => x.id !== g.id);
      data.contributions = data.contributions.filter((c) => c.goalId !== g.id);
      save(); render();
    };
  });
  $('#sAddCat').onclick = () => {
    const name = $('#sNewCat').value.trim();
    if (!name) return;
    if (data.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) return toast('Esa categoría ya existe');
    data.categories.push({ name, budget: 0 }); save(); render();
  };
  $('#sAddGoal').onclick = () => {
    const name = $('#sNewGoal').value.trim();
    if (!name) return;
    if (data.goals.some((g) => g.name.toLowerCase() === name.toLowerCase())) return toast('Ese objetivo ya existe');
    data.goals.push({ id: uid(), name, target: 0 }); save(); render();
  };
  $('#sXlsx').onchange = importExcel;
  const syncPeriod = () => { const k = $('#xPeriod').value; $('#xMonthL').hidden = k !== 'month'; $('#xYearL').hidden = k !== 'year'; };
  $('#xPeriod').onchange = syncPeriod; syncPeriod();
  $('#xXlsx').onclick = () => exportPeriod('xlsx');
  $('#xCsv').onclick = () => exportPeriod('csv');
  $('#sCsvIn').onchange = (e) => importCsv(e);
  $('#sWipe').onclick = () => {
    const cloudNote = acct.hasAccount() ? ' Como tienes cuenta, TAMBIÉN se borrarán de la nube y de tus otros móviles.' : '';
    if (prompt(`Se borrarán TODOS los datos de tu modo individual.${cloudNote} Escribe BORRAR para confirmar`) === 'BORRAR') {
      data = defaultData(); save(); render(); toast('Datos borrados');
    }
  };
}

// ---------- copia de seguridad ----------
const LAST_BACKUP = 'gastos.lastbackup', SNOOZE = 'gastos.backuplater';
function lastBackupDays() {
  try {
    const t = localStorage.getItem(LAST_BACKUP);
    return t ? Math.floor((Date.now() - Date.parse(t)) / 86400000) : null;
  } catch { return null; }
}
/** La única copia: un botón guarda todo (individual, compartido y fotos) y otro la recupera. */
function backupCard() {
  const old = lastBackupDays() === null || lastBackupDays() > 30;
  return `<section class="card set">${h2('Copia de seguridad', 'Un solo archivo con todo: tus gastos individuales, los grupos compartidos, las fotos de tickets y los ajustes. Guárdalo en Archivos, Drive o envíatelo. Para recuperarlo, en este u otro móvil, toca «Recuperar una copia» y elige ese archivo.')}
    <p class="small ${old ? 'warnmsg' : 'mut'}">${lastBackupText()}</p>
    <div class="row"><button type="button" class="btn primary wide" data-backup>${icon('share')}Guardar copia de todo</button></div>
    <div class="row"><label class="btn wide filebtn">Recuperar una copia<input type="file" data-restore accept=".json,application/json,text/plain" hidden></label></div></section>`;
}
document.addEventListener('click', (e) => {
  if (e.target.closest('[data-backup]')) exportFull();
  if (e.target.closest('[data-later]')) { try { localStorage.setItem(SNOOZE, String(Date.now())); } catch { /* opcional */ } $('#banner').hidden = true; }
});
document.addEventListener('change', (e) => { if (e.target.matches('[data-restore]')) restoreFull(e); });
function lastBackupText() {
  const d = lastBackupDays();
  if (d === null) return 'Todavía no has guardado ninguna copia en este móvil.';
  return d === 0 ? 'Última copia: hoy.' : `Última copia: hace ${d} día${d === 1 ? '' : 's'}.`;
}
function markBackup() { try { localStorage.setItem(LAST_BACKUP, new Date().toISOString()); } catch { /* opcional */ } }

async function exportFull() {
  try {
    const sh = shared.getState();
    const photos = {};
    for (const e of sh.groups.flatMap((g) => g.entries)) {
      if (e.photoId && !photos[e.photoId]) {
        const blob = await getPhoto(e.photoId);
        if (blob) photos[e.photoId] = await blobToDataURL(blob);
      }
    }
    const backup = buildBackup({ individual: data, shared: sh, photos, settings: { autoRead: autoReadOn() }, lists: lists.getStore() });
    const r = await deliver(`gastos-copia-completa-${localISO()}.json`, JSON.stringify(backup), 'application/json');
    if (r === 'cancelled') return;
    markBackup();
    $('#banner').hidden = true;
    toast(r === 'shared' ? 'Copia enviada. Guárdala en un sitio seguro.' : 'Copia descargada (busca en Descargas / Archivos).', null, null, 8000);
    if (tab === 'ajustes') render();
  } catch { toast('No se pudo crear la copia'); }
}

async function restoreFull(ev) {
  const f = ev.target.files[0];
  if (!f) return;
  try {
    const b = parseBackup(JSON.parse(await f.text()));
    if (!(await confirmSheet({ title: 'Recuperar esta copia', text: `Contiene: ${describeBackup(b)}. Sustituye los datos que tienes ahora.`, ok: 'Recuperar' }))) return;
    await addSnap(data, 'Antes de recuperar una copia');
    data = b.individual; save();
    if (b.shared) shared.setState(b.shared);
    if (b.lists) lists.setStore(b.lists);
    for (const [id, url] of Object.entries(b.photos)) await putPhoto(id, await dataURLToBlob(url)).catch(() => {});
    if (b.kind === 'completa') setAutoRead(b.settings.autoRead);
    render();
    toast('Copia recuperada', null, null, 8000);
  } catch (err) { toast(err instanceof SyntaxError ? 'El archivo no es una copia válida' : (err.message || 'Archivo no válido'), null, null, 8000); }
  finally { ev.target.value = ''; }
}

async function importCsv(ev) {
  const f = ev.target.files[0];
  if (!f) return;
  try {
    const { rows, errors } = parseMovementsCSV(await f.text());
    if (!rows.length) { toast(errors[0] || 'No hay movimientos que importar', null, null, 8000); return; }
    if (!confirm(`Se encontraron ${rows.length} movimientos${errors.length ? ` (${errors.length} líneas no se pudieron leer)` : ''}.\nLos que ya tengas (mismo tipo, fecha, importe y concepto) se omiten. ¿Importar?`)) return;
    const r = applyMovements(data, rows);
    save(); render();
    const bits = [['gastos', r.expense], ['ingresos', r.income], ['aportaciones', r.goal], ['inversiones', r.invest]].filter(([, n]) => n).map(([l, n]) => `${n} ${l}`);
    toast(`Importado: ${bits.join(', ') || 'nada nuevo'}${r.skipped ? ` · ${r.skipped} ya estaban` : ''}`, null, null, 8000);
  } catch { toast('No se pudo leer el CSV'); }
  finally { ev.target.value = ''; }
}

// ---------- borrar categoría (con destino para sus gastos) ----------
const dlgCat = $('#dlgCat');
let delCatName = '';
function openDelCat(name) {
  delCatName = name;
  const use = categoryUse(data, name);
  $('#catTitle').textContent = `Borrar «${name}»`;
  const parts = [];
  if (use.expenses) parts.push(`${use.expenses} gasto${use.expenses === 1 ? '' : 's'}`);
  if (use.payments) parts.push(`${use.payments} gran${use.payments === 1 ? '' : 'des'} pago${use.payments === 1 ? '' : 's'}`);
  $('#catInfo').textContent = parts.length
    ? `Tiene ${parts.join(' y ')}. Se moverán a la categoría que elijas: no se pierde ninguno.`
    : 'No tiene gastos: se borra sin más.';
  const others = data.categories.map((c) => c.name).filter((n) => n !== name);
  const opts = [...others];
  if (!opts.some((n) => n.toLowerCase() === 'otros')) opts.push('Otros');
  $('#catTarget').replaceChildren(...opts.map((n) => Object.assign(document.createElement('option'), { value: n, textContent: n === 'Otros' && !others.includes('Otros') ? 'Otros (nueva)' : n })));
  $('#catTarget').value = others.find((n) => n.toLowerCase() === 'otros') || others[0] || 'Otros';
  dlgCat.showModal();
}
$('#catForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const snapshot = JSON.stringify(data);
  const r = deleteCategory(data, delCatName, $('#catTarget').value);
  dlgCat.close();
  if (!r.ok) { toast(r.error); return; }
  save(); render();
  toast(r.moved ? `Categoría borrada · ${r.moved} elementos movidos a «${r.target}»` : 'Categoría borrada', 'Deshacer',
    () => { data = validateBackup(JSON.parse(snapshot)); save(); render(); }, 9000);
});
$('#catCancel').onclick = () => dlgCat.close();

// Al tocar fuera de un campo, se "cierra" el campo (así se guarda lo escrito aunque el móvil no avise del cambio).
document.addEventListener('pointerdown', (e) => {
  const a = document.activeElement;
  if (a && a !== e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) && !e.target.closest('input,select,textarea,label')) a.blur();
}, true);

// Recordatorio suave de copia de seguridad
queueMicrotask(() => {
  const days = lastBackupDays();
  const has = data.expenses.length + data.incomes.length + data.investments.length + shared.allGroups().reduce((a, g) => a + g.entries.length, 0) >= 5;
  let later = 0;
  try { later = Number(localStorage.getItem(SNOOZE)) || 0; } catch { /* opcional */ }
  if (!has || (days !== null && days <= 30) || Date.now() - later < 7 * 86400000) return;      // «Ahora no» calla el aviso una semana
  banner('Hace tiempo que no guardas una copia de seguridad.');
  $('#banner').insertAdjacentHTML('beforeend', '<div class="row"><button type="button" class="btn primary" data-backup>Guardar copia ahora</button><button type="button" class="btn" data-later>Ahora no</button></div>');
});

/** Exporta el periodo elegido en Ajustes a .xlsx (dos hojas) o CSV. */
async function exportPeriod(kind) {
  try {
    const sh = shared.allGroups().length ? shared.allGroups() : null;
    const includeShared = !!sh && (!$('#xShared') || $('#xShared').checked);
    const range = periodBounds($('#xPeriod').value, { today: localISO(), month: $('#xMonth').value, year: Number($('#xYear').value) }, allDates(data, sh));
    const movements = buildMovements(data, sh, range, { includeShared });
    if (!movements.length) return toast(`No hay movimientos en ${range.label.toLowerCase()}`);
    if (kind === 'csv') return send(`gastos-${range.file}.csv`, periodCSV(movements), 'text/csv');
    toast('Preparando el Excel…', null, null, 2500);
    await loadSheetJS();
    const buf = toXlsx(window.XLSX, { movements, summary: buildSummary(data, sh, range, { includeShared, today: localISO() }), label: range.label });
    await send(`gastos-${range.file}.xlsx`, new Blob([buf], { type: XLSX_MIME }), XLSX_MIME);
  } catch (err) { toast(err.message || 'No se pudo exportar', null, null, 8000); }
}

async function send(name, text, type) {
  const r = await deliver(name, text, type);
  if (r !== 'cancelled') toast(r === 'shared' ? 'Enviado' : 'Descargado (busca en Descargas / Archivos)');
}

// ---------- importar Excel (SheetJS bajo demanda) ----------
async function importExcel(e) {
  const f = e.target.files[0]; if (!f) return;
  try {
    await loadSheetJS();
    const wb = window.XLSX.read(await f.arrayBuffer(), { type: 'array' });
    const name = wb.SheetNames.find((n) => n.trim().toLowerCase() === 'gastos');
    if (!name) throw new Error('No encuentro la hoja "Gastos"');
    const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, range: 4, defval: null });
    const plan = parsePlan(rows, t0.getFullYear());
    if (!plan.categories.length) throw new Error('La hoja "Gastos" no tiene filas válidas');
    const dash = wb.Sheets[wb.SheetNames.find((n) => n.trim().toLowerCase() === 'dashboard')] || {};
    const income = Number(dash.B7?.v) || 0;
    const investment = dash.C7?.v === 'Fijo' ? Number(dash.E7?.v) || 0 : round2(income * (Number(dash.G7?.v) || 0));
    const avg = round2(plan.categories.reduce((a, c) => a + c.budget, 0));
    if (!confirm(`Plan encontrado: ${plan.categories.length} categorías (${eur(avg)} al mes de media) y ${plan.payments.length} gran(des) pago(s)`
      + `${income ? `. Sueldo ${eur(income)}, inversión ${eur(investment)}` : ''}.\n\nSustituye categorías y grandes pagos actuales. Tus gastos, ingresos extra y aportaciones no se tocan. ¿Continuar?`)) return;
    data.categories = plan.categories; data.payments = plan.payments;
    if (income) { data.income = income; data.investment = investment; }
    save(); render(); toast('Plan importado');
  } catch (err) { toast(err.message || 'No se pudo importar', null, null, 8000); }
  finally { e.target.value = ''; }
}

// ---------- formulario: gasto / ingreso extra / aportación ----------
const dlg = $('#dlg');
const MODE_TEXT = {
  expense: { new: 'Nuevo gasto', edit: 'Editar gasto', legend: 'Categoría', concept: 'Concepto (opcional)', ph: 'Ej. supermercado' },
  income: { new: 'Nuevo ingreso extra', edit: 'Editar ingreso extra', legend: '', concept: 'Concepto (opcional)', ph: 'Ej. paga extra, regalo...' },
  goal: { new: 'Nueva aportación', edit: 'Editar aportación', legend: 'Objetivo', concept: 'Nota (opcional)', ph: 'Ej. ahorro de octubre' },
};
const findItem = (type, id) => (type === 'expense' ? data.expenses : type === 'income' ? data.incomes : data.contributions).find((x) => x.id === id);

function openForm(m = 'expense', id = null) {
  mode = m; editing = id;
  touched = { date: false, cat: false };
  scanToken++;
  if (mode === 'goal' && data.goals.length === 0) { data.goals.push({ id: uid(), name: 'Viaje', target: 0 }); save(); }
  const item = id ? findItem(mode, id) : null;
  $('#modes').hidden = !!id;                                  // al editar no se cambia de tipo
  $('#fDelete').hidden = !id;
  $('#fError').hidden = true;
  setScanStatus($('#fScanStatus'), '');
  for (const f of ['fAmount', 'fConcept', 'fDate']) $(`#${f}`).classList.remove('auto');
  $('#fAmount').value = item ? dec(item.amount) : '';
  $('#fConcept').value = item ? (item.concept || '') : '';
  $('#fDate').value = item ? item.date : (inCurrentMonth() ? localISO() : `${cur.y}-${pad(cur.m)}-01`);
  const last = (() => { try { return localStorage.getItem('gastos.lastcat'); } catch { return null; } })();
  if (mode === 'expense') { const n = catNames(); chosen = item ? item.category : (last && n.includes(last) ? last : n[0]); }
  if (mode === 'goal') { chosen = item ? item.goalId : data.goals[0].id; }
  refreshForm();
  dlg.showModal();
  $('#fAmount').focus();
}

function refreshForm() {
  const tx = MODE_TEXT[mode];
  $('#dlgTitle').textContent = editing ? tx.edit : tx.new;
  document.querySelectorAll('#modes button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === mode)));
  $('#scanWrap').hidden = mode !== 'expense' || !!editing;
  $('#fCatsWrap').hidden = mode === 'income';
  $('#fCatsLegend').textContent = tx.legend;
  $('#fConceptLabel').firstChild.textContent = `${tx.concept} `;
  $('#fConcept').placeholder = tx.ph;
  const options = mode === 'goal' ? data.goals.map((g) => ({ id: g.id, label: g.name })) : mode === 'expense' ? catNames().map((n) => ({ id: n, label: n })) : [];
  $('#fCats').replaceChildren(...options.map((o) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = o.label; b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(o.id === chosen));
    b.onclick = () => { chosen = o.id; touched.cat = true; refreshForm(); };
    return b;
  }));
}

document.querySelectorAll('#modes button').forEach((b) => {
  b.onclick = () => {
    if (b.dataset.mode === 'big') { dlg.close(); openPay(); return; }       // el gran gasto tiene su propia hoja
    mode = b.dataset.mode;
    if (mode === 'goal' && data.goals.length === 0) { data.goals.push({ id: uid(), name: 'Viaje', target: 0 }); save(); }
    if (mode === 'expense') chosen = catNames()[0];
    if (mode === 'goal') chosen = data.goals[0].id;
    refreshForm();
  };
});
function fail(msg) { const p = $('#fError'); p.textContent = msg; p.hidden = false; }

// --- escanear ticket (modo individual) ---
for (const id of ['fAmount', 'fConcept']) $(`#${id}`).addEventListener('input', (e) => e.target.classList.remove('auto'));
$('#fDate').addEventListener('input', (e) => { touched.date = true; e.target.classList.remove('auto'); });
$('#fScanCam').onclick = () => $('#fFileCam').click();
$('#fScanPick').onclick = () => $('#fFilePick').click();
for (const id of ['fFileCam', 'fFilePick']) {
  $(`#${id}`).onchange = async (ev) => {
    const file = ev.target.files[0];
    ev.target.value = '';
    if (!file) return;
    const my = ++scanToken;
    const st = $('#fScanStatus');
    try {
      const p = await scanTicket(file, { categories: catNames(), el: st });
      if (my !== scanToken) return;                              // se cerró el formulario o se escaneó otro
      const free = (el) => !el.value.trim() || el.classList.contains('auto');
      const put = (el, v) => { el.value = v; el.classList.add('auto'); };
      if (p.amount != null && free($('#fAmount'))) put($('#fAmount'), dec(p.amount));
      if (p.place && free($('#fConcept'))) put($('#fConcept'), p.place);
      if (p.date && !touched.date) put($('#fDate'), p.date);
      if (p.category && !touched.cat) { chosen = p.category; refreshForm(); }
      const d = describeScan(p);
      setScanStatus(st, d.text, d.kind);
    } catch (err) {
      if (my === scanToken) setScanStatus(st, `${err.message || 'No se pudo leer el ticket'}. Rellénalo a mano.`, 'warn');
    }
  };
}

$('#form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const amount = parseAmount($('#fAmount').value);
  const date = $('#fDate').value;
  if (amount === null) return fail('Escribe un importe válido (mayor que 0).');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail('Elige una fecha.');
  if (mode !== 'income' && !chosen) return fail(mode === 'goal' ? 'Elige un objetivo.' : 'Elige una categoría.');
  const concept = $('#fConcept').value.trim().slice(0, 80);
  const list = mode === 'expense' ? data.expenses : mode === 'income' ? data.incomes : data.contributions;
  const fields = mode === 'expense' ? { amount, date, category: chosen, concept }
    : mode === 'income' ? { amount, date, concept } : { amount, date, goalId: chosen, concept };
  if (editing) Object.assign(findItem(mode, editing), fields);
  else list.push({ id: uid(), ...fields });
  if (mode === 'expense') { try { localStorage.setItem('gastos.lastcat', chosen); } catch { /* opcional */ } }
  save();
  scanToken++;
  dlg.close();
  const [y, m] = date.split('-').map(Number);
  cur = { y, m };                                            // salta al mes del movimiento
  render();
  const what = mode === 'expense' ? `gasto de ${eur(amount)} en ${chosen}` : mode === 'income' ? `ingreso extra de ${eur(amount)}`
    : `aportación de ${eur(amount)} a ${data.goals.find((g) => g.id === chosen)?.name}`;
  toast(`Guardado: ${what}`);
});
$('#fCancel').onclick = () => { scanToken++; dlg.close(); };
dlg.addEventListener('close', () => { scanToken++; });
$('#fDelete').onclick = () => {
  const list = mode === 'expense' ? data.expenses : mode === 'income' ? data.incomes : data.contributions;
  const i = list.findIndex((x) => x.id === editing);
  if (i < 0) return;
  const [gone] = list.splice(i, 1);
  save(); dlg.close(); render();
  toast('Borrado', 'Deshacer', () => { list.push(gone); save(); render(); });
};

// ---------- formulario: gran pago ----------
const dlgPay = $('#dlgPay');
$('#pMonth').replaceChildren(...MONTHS.map((n, i) => Object.assign(document.createElement('option'), { value: String(i + 1), textContent: n })));

function openPay(id = null) {
  payEditing = id;
  const p = id ? data.payments.find((x) => x.id === id) : null;
  $('#payTitle').textContent = p ? 'Editar gran gasto' : 'Nuevo gran gasto';
  $('#pName').value = p ? p.name : '';
  $('#pAmount').value = p ? dec(p.amount) : '';
  $('#pMonth').value = String(p ? p.month : t0.getMonth() + 1);
  $('#pYear').value = String(p ? p.year : t0.getFullYear());
  $('#pRepeat').checked = p ? p.repeat : false;
  payCat = p ? p.category : catNames()[0];
  paySpread = p ? p.spread : 6;
  payDir = p ? (p.dir === 'after' ? 'after' : 'before') : 'after';
  payCustom = !SPREADS.includes(paySpread);
  $('#pCustom').value = String(paySpread);
  $('#pDelete').hidden = !p;
  $('#pError').hidden = true;
  drawPay();
  dlgPay.showModal();
  $('#pName').focus();
}

function drawPay() {
  const mk = (items, isOn, onPick) => items.map(([val, label]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label; b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(isOn(val)));
    b.onclick = () => { onPick(val); drawPay(); };
    return b;
  });
  $('#pCats').replaceChildren(...mk(catNames().map((n) => [n, n]), (v) => v === payCat, (v) => { payCat = v; }));
  const isCustom = payCustom || !SPREADS.includes(paySpread);
  const spreadItems = [...SPREADS.map((n) => [n, n === 1 ? '1 mes' : `${n} meses`]), ['custom', 'Otro…']];
  $('#pSpreads').replaceChildren(...mk(spreadItems, (v) => (v === 'custom' ? isCustom : !isCustom && v === paySpread), (v) => {
    if (v === 'custom') { payCustom = true; if (paySpread < 2) paySpread = 2; $('#pCustom').value = String(paySpread); } else { payCustom = false; paySpread = v; }
  }));
  $('#pCustomL').hidden = !isCustom;
  $('#pDir').replaceChildren(...mk([['after', 'Repartir después'], ['before', 'Ahorrar antes']], (v) => v === payDir, (v) => { payDir = v; }));
  $('#pDirNote').textContent = payDir === 'after'
    ? 'Ya lo pagaste (o lo pagas ahora): se cuenta en cuotas mensuales desde el mes del pago.'
    : 'Lo pagarás en esa fecha: vas apartando una parte cada mes anterior al pago.';
  const a = parseAmount($('#pAmount').value);
  const m = Number($('#pMonth').value), y = Number($('#pYear').value);
  let txt = '';
  if (a && m && y) {
    const n = paySpread;
    if (n === 1) txt = `Se cuenta ${eur(a)} entero en ${MONTHS[m - 1]} ${y}.`;
    else if (payDir === 'after') {
      const end = y * 12 + (m - 1) + (n - 1);
      txt = `Cuenta ${eur(a / n)} al mes durante ${n} meses (de ${monthLabel(y, m)} a ${monthLabel(Math.floor(end / 12), (end % 12) + 1)}).`;
    } else {
      const idx = y * 12 + (m - 1) - (n - 1);
      txt = `Apartas ${eur(a / n)} al mes durante ${n} meses (de ${monthLabel(Math.floor(idx / 12), (idx % 12) + 1)} a ${monthLabel(y, m)}) y el mes del pago ya está cubierto.`;
    }
  }
  $('#pPreview').textContent = txt;
}
['pAmount', 'pMonth', 'pYear'].forEach((id) => $(`#${id}`).addEventListener('input', drawPay));
$('#pCustom').addEventListener('input', () => { const n = Math.round(Number($('#pCustom').value)); if (n >= 1 && n <= 60) { paySpread = n; drawPay(); } });

$('#payForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const err = (msg) => { const p = $('#pError'); p.textContent = msg; p.hidden = false; };
  const name = $('#pName').value.trim();
  const amount = parseAmount($('#pAmount').value);
  const year = Number($('#pYear').value), month = Number($('#pMonth').value);
  if (!name) return err('Escribe qué es el pago.');
  if (amount === null) return err('Escribe un importe válido (mayor que 0).');
  if (!(year >= 2020 && year <= 2100)) return err('Año no válido.');
  if (!(paySpread >= 1 && paySpread <= 60)) return err('Elige entre 1 y 60 meses.');
  const item = { name: name.slice(0, 60), category: payCat, amount, month, year, spread: paySpread, dir: payDir, repeat: $('#pRepeat').checked };
  if (payEditing) Object.assign(data.payments.find((x) => x.id === payEditing), item);
  else data.payments.push({ id: uid(), ...item });
  save(); dlgPay.close(); render(); toast('Gran gasto guardado');
});
$('#pCancel').onclick = () => dlgPay.close();
$('#pDelete').onclick = () => {
  const i = data.payments.findIndex((x) => x.id === payEditing);
  if (i < 0) return;
  const [gone] = data.payments.splice(i, 1);
  save(); dlgPay.close(); render();
  toast('Gran gasto borrado', 'Deshacer', () => { data.payments.push(gone); save(); render(); });
};

// ---------- navegación ----------
$('#fab').onclick = () => {
  if (tab === 'listas') return lists.startNew();
  if (tab !== 'mes' && tab !== 'hist') { tab = 'mes'; render(); }
  return appMode === 'shared' ? shared.openAdd() : openForm('expense');
};
$('#view').addEventListener('click', (e) => {
  if (e.target.closest('[data-act=import]')) { $('#impFile').click(); return; }
  const payBtn = e.target.closest('[data-pay]');
  if (payBtn) { openPay(payBtn.dataset.pay); return; }
  if (e.target.closest('[data-act=addpay]')) { openPay(); return; }
  const it = e.target.closest('.item[data-type]');
  if (!it) return;
  if (it.dataset.type === 'invest') {
    const i = data.investments.findIndex((x) => x.id === it.dataset.id);
    if (i >= 0 && confirm('¿Borrar esta inversión?')) {
      const [gone] = data.investments.splice(i, 1);
      save(); render();
      toast('Inversión borrada', 'Deshacer', () => { data.investments.push(gone); save(); render(); });
    }
    return;
  }
  openForm(it.dataset.type, it.dataset.id);
});
imp.init({ getData: () => data, save, render, catNames, shared });

// Deslizar un movimiento a la izquierda para borrarlo (con "Deshacer").
function quickDelete(type, id) {
  const list = type === 'expense' ? data.expenses : type === 'income' ? data.incomes : type === 'goal' ? data.contributions : null;
  const i = list ? list.findIndex((x) => x.id === id) : -1;
  if (i < 0) return;
  const [gone] = list.splice(i, 1);
  save(); render();
  toast('Borrado', 'Deshacer', () => { list.push(gone); save(); render(); });
}
initSwipe($('#view'), (el) => {
  if (el.dataset.delSid) shared.quickDelete(el.dataset.delSid);
  else if (el.dataset.delType) quickDelete(el.dataset.delType, el.dataset.delId);
});
$('#impFile').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) imp.startImport(f); };
const enterView = (dir = '') => { const v = $('#view'); v.classList.remove('from-left', 'from-right'); if (dir) v.classList.add(dir); v.classList.add('enter'); setTimeout(() => v.classList.remove('enter', 'from-left', 'from-right'), 650); };   // animación solo al cambiar de pestaña
const goTab = (t) => { if (t === tab) return; tab = t; render(); enterView(); scrollTo(0, 0); };
document.querySelectorAll('.tabs button[data-tab]').forEach((b) => { b.onclick = () => goTab(b.dataset.tab); });
addEventListener('gastos:gotab', (e) => goTab(e.detail));
document.addEventListener('click', (e) => {
  const sub = e.target.closest('[data-sub]');
  if (sub) { goTab(sub.dataset.sub); return; }
  if (e.target.closest('[data-ghelp]')) showHelp({ mode: appMode, tab: 'mes' });
  const tl = e.target.closest('[data-tile]');
  if (tl) { homeTile = homeTile === tl.dataset.tile ? '' : tl.dataset.tile; render(); if (homeTile) requestAnimationFrame(() => document.querySelector('.atiles')?.nextElementSibling?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })); }
  if (e.target.closest('[data-allcats]')) { homeAllCats = !homeAllCats; render(); }
});
const shift = (d) => {
  if (appMode === 'shared') { shared.shift(d); render(); return; }
  cur.m += d; if (cur.m < 1) { cur.m = 12; cur.y--; } if (cur.m > 12) { cur.m = 1; cur.y++; } render();
};
$('#prev').onclick = () => shift(-1);
$('#next').onclick = () => shift(1);

function setMode(next, dir = '') {
  if (next === appMode) return;
  if (appMode === 'ind' || appMode === 'shared') tabByMode[appMode] = tab;
  const first = appMode === 'choose';
  appMode = next;
  tab = tabByMode[next] || 'mes';
  try { localStorage.setItem('gastos.mode', next); } catch { /* opcional */ }
  render(); enterView(first ? '' : dir);
}

// Delegado en document: funciona aunque se re-dibuje la pantalla
document.addEventListener('click', (e) => {
  const pick = e.target.closest('[data-appmode]');
  if (pick) { setMode(pick.dataset.appmode, pick.dataset.appmode === 'shared' ? 'from-right' : 'from-left'); return; }
  if (e.target.closest('#updateApp, .upd')) updateApp();
});
shared.init({ backupCard, render, goShared: () => { if (appMode === 'shared') { tab = 'mes'; render(); } else { tabByMode.shared = 'mes'; setMode('shared'); } } });
// Copia automática diaria en este móvil (si hay datos y la última tiene más de 20 horas)
(async () => {
  if (data.expenses.length + data.incomes.length + data.investments.length + data.payments.length === 0) return;
  if (Date.now() - (await lastSnapAt()) > 20 * 3600 * 1000) addSnap(data, 'Copia automática diaria');
})();
lists.init({ getUid: () => acct.getUser()?.uid || '', getGroups: () => shared.allGroups(), render });
initDrawer({
  getState: () => { const p = acct.getProfile(); return { name: p?.name || 'Yo', email: p?.email || '', hasAccount: acct.hasAccount(), isLocal: acct.isLocal(), mode: appMode }; },
  setMode: (m) => setMode(m, m === 'shared' ? 'from-right' : 'from-left'),
  goSettings: () => { tab = 'ajustes'; render(); enterView(); },
  upload: () => acct.syncNow(),
  switchAccount: () => acct.changeAccount(),
  signOut: () => acct.logout(),
  login: () => acct.startLogin('signup'),
  update: () => updateApp(),
  version: APP_VERSION,
});
initSheetDrag();
initModeSwipe($('#view'), { current: () => appMode, setMode });
$('#helpBtn').onclick = () => showHelp({ mode: appMode, tab });
$('#led').onclick = () => showHelp({ mode: appMode, tab });
acct.init({
  render,
  getData: () => data,
  hasData: () => data.expenses.length + data.incomes.length + data.investments.length + data.contributions.length + data.payments.length > 0,
  setData: (obj) => { data = validateBackup(obj); persist(); render(); },     // viene de la nube: se guarda sin volver a subirlo
  wipe: () => { data = defaultData(); persist(); shared.setState({}); },
  onSignedIn: () => { shared.kickSync(); render(); shared.onAccount(); },
  snapshot: (reason) => addSnap(data, reason),
  merge: (cloudData) => { data = validateBackup(mergeData(data, cloudData, false)); persist(); render(); },     // viene de la nube: se guarda sin volver a subirlo
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
render();
