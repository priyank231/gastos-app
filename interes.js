// Calculadora de interés compuesto (v34): solo desde el menú lateral. Cálculo puro + hoja con gráfico y tabla.
import { eur } from './core.js';

/** "1.000,50" / "1000.5" / "7" -> número (>= 0) o null. */
export function num(text) {
  let s = String(text ?? '').trim().replace(/\s|€|%/g, '');
  if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Proyección año a año. Aportación al final de cada mes.
 * p: { initial, monthly, rate (% anual), years, growth (% subida anual de la aportación), inflation (%), freq: 'm' | 'a' }
 * freq 'm': capitaliza cada mes (tipo/12). freq 'a': una vez al año; las aportaciones del año rinden la parte proporcional.
 * Devuelve [{ year, contributed, interest, total, real }] (acumulados a fin de cada año).
 */
export function project(p) {
  const r = (p.rate || 0) / 100, g = (p.growth || 0) / 100, inf = (p.inflation || 0) / 100;
  const years = Math.max(0, Math.min(80, Math.round(p.years || 0)));
  let bal = p.initial || 0, contributed = p.initial || 0, m = p.monthly || 0;
  const rows = [];
  for (let y = 1; y <= years; y++) {
    if (p.freq === 'a') {
      let extra = 0;
      for (let k = 1; k <= 12; k++) extra += m * r * (12 - k) / 12;
      bal = bal * (1 + r) + 12 * m + extra;
    } else {
      for (let k = 0; k < 12; k++) bal = bal * (1 + r / 12) + m;
    }
    contributed += 12 * m;
    rows.push({ year: y, contributed, interest: bal - contributed, total: bal, real: bal / (1 + inf) ** y });
    m *= 1 + g;
  }
  return rows;
}

/** Aportación mensual (primer año) necesaria para llegar a `target` € al final. null si no hace falta o no es posible. */
export function monthlyFor(target, p) {
  const end = (q) => { const rows = project(q); return rows.length ? rows[rows.length - 1].total : q.initial || 0; };
  const a = end({ ...p, monthly: 0 }), b = end({ ...p, monthly: 1 }) - a;
  if (!(target > 0) || b <= 0) return null;
  return Math.max(0, (target - a) / b);
}

/* ---------- Interfaz ---------- */

const K = 'gastos.interes';
const DEF = { initial: '1000', monthly: '100', rate: '7', years: '20', growth: '0', inflation: '2', freq: 'm', target: '' };
const load = () => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(K) || '{}') }; } catch { return { ...DEF }; } };
const save = (v) => { try { localStorage.setItem(K, JSON.stringify(v)); } catch { /* opcional */ } };
const e0 = (n) => Math.round(n).toLocaleString('es-ES', { useGrouping: 'always' });
const short = (n) => (n >= 1e6 ? `${(n / 1e6).toLocaleString('es-ES', { maximumFractionDigits: 1 })} M€` : n >= 1e3 ? `${Math.round(n / 1e3).toLocaleString('es-ES')} k€` : `${Math.round(n)} €`);

function chart(rows) {
  if (!rows.length) return '';
  const W = 340, H = 190, L = 44, B = 22, T = 8, pw = W - L - 6, ph = H - B - T;
  const max = Math.max(...rows.map((r) => r.total)) || 1;
  const step = 10 ** Math.floor(Math.log10(max)), nice = Math.ceil(max / step) * step;
  const y = (v) => T + ph - (v / nice) * ph;
  const bw = pw / rows.length, w = Math.max(2, bw - (rows.length > 30 ? 1 : 2));
  const every = Math.ceil(rows.length / 8);
  const ticks = [0, nice / 2, nice];
  let s = ticks.map((t) => `<line x1="${L}" x2="${W - 6}" y1="${y(t)}" y2="${y(t)}" class="ic-grid"/><text x="${L - 6}" y="${y(t) + 4}" text-anchor="end" class="ic-ax">${short(t)}</text>`).join('');
  rows.forEach((r, i) => {
    const x = L + i * bw + (bw - w) / 2, c = Math.max(0, r.contributed), it = Math.max(0, r.interest);
    const yc = y(c), yt = y(c + it), gap = it > 0 && yc - yt > 2 ? 1 : 0;
    s += `<g class="ic-bar" data-i="${i}"><rect x="${L + i * bw}" y="${T}" width="${bw}" height="${ph}" fill="transparent"/>`
      + `<rect x="${x}" y="${yc}" width="${w}" height="${Math.max(0, T + ph - yc)}" class="ic-apo"/>`
      + (it > 0 ? `<rect x="${x}" y="${yt}" width="${w}" height="${Math.max(0, yc - yt - gap)}" rx="${Math.min(3, w / 2)}" class="ic-int"/>` : '')
      + '</g>';
    if ((r.year % every === 0) || i === 0) s += `<text x="${L + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle" class="ic-ax">${r.year}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="ic-chart" role="img" aria-label="Gráfico por año: aportado e intereses">${s}</svg>`;
}

export function openInteres() {
  if (document.querySelector('dialog.interes')) return;
  const v = load();
  const d = document.createElement('dialog');
  d.className = 'sheet tall interes';
  const f = (id, label, hint) => `<label>${label}<input data-f="${id}" inputmode="decimal" value="${v[id]}" placeholder="${hint}"></label>`;
  d.innerHTML = `<div class="grab" aria-hidden="true"></div>
    <h2>Interés compuesto</h2>
    <p class="mut small">Cuánto puede crecer tu dinero si inviertes y reinviertes los intereses. Es una estimación: la rentabilidad real varía.</p>
    <div class="ic-grid2">${f('initial', 'Capital inicial (€)', '0')}${f('monthly', 'Aportación mensual (€)', '0')}${f('rate', 'Interés anual (%)', '7')}${f('years', 'Años', '20')}${f('growth', 'Subida anual aportación (%)', '0')}${f('inflation', 'Inflación anual (%)', '2')}</div>
    <label>Capitalización</label>
    <div class="seg" role="group" aria-label="Capitalización"><button type="button" data-freq="m">Mensual</button><button type="button" data-freq="a">Anual</button></div>
    <section class="card ic-res" aria-live="polite"></section>
    <section class="card"><h4 class="ic-h">Objetivo</h4>
      ${f('target', '¿Cuánto quieres tener al final? (€)', 'Ej. 100000')}
      <p class="ic-goal small"></p></section>
    <section class="card ic-tablewrap"><h4 class="ic-h">Año a año</h4><div class="ic-table"></div></section>
    <div class="row"><button type="button" class="btn primary wide" data-close>Cerrar</button></div>`;

  const params = () => ({
    initial: num(v.initial) ?? 0, monthly: num(v.monthly) ?? 0, rate: num(v.rate) ?? 0, years: num(v.years) ?? 0,
    growth: num(v.growth) ?? 0, inflation: num(v.inflation) ?? 0, freq: v.freq,
  });
  function draw() {
    d.querySelectorAll('[data-freq]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.freq === v.freq)));
    const p = params(), rows = project(p), last = rows[rows.length - 1];
    const res = d.querySelector('.ic-res');
    if (!last) { res.innerHTML = '<p class="mut">Pon al menos 1 año.</p>'; d.querySelector('.ic-table').innerHTML = ''; d.querySelector('.ic-goal').textContent = ''; return; }
    res.innerHTML = `<div class="ic-kpi"><small>Total en ${last.year} ${last.year === 1 ? 'año' : 'años'}</small><b>${eur(last.total)}</b>
        <small>${p.inflation > 0 ? `≈ ${eur(last.real)} en euros de hoy` : '&nbsp;'}</small></div>
      <div class="ic-legend"><span><i class="ic-sw ic-apo"></i>Aportado <b>${eur(last.contributed)}</b></span><span><i class="ic-sw ic-int"></i>Intereses <b>${eur(last.interest)}</b></span></div>
      ${chart(rows)}
      <p class="ic-tip small mut">Toca una barra para ver el detalle de ese año.</p>`;
    const tip = res.querySelector('.ic-tip');
    res.querySelectorAll('.ic-bar').forEach((g) => {
      const show = () => {
        const r = rows[+g.dataset.i];
        res.querySelectorAll('.ic-bar.on').forEach((o) => o.classList.remove('on'));
        g.classList.add('on');
        tip.classList.remove('mut');
        tip.innerHTML = `<b>Año ${r.year}:</b> ${eur(r.total)} · aportado ${eur(r.contributed)} · intereses ${eur(r.interest)}`;
      };
      g.addEventListener('pointerenter', show);
      g.addEventListener('click', show);
    });
    d.querySelector('.ic-table').innerHTML = `<p class="small mut">Importes en euros, redondeados.</p><table><thead><tr><th>Año</th><th>Aportado</th><th>Intereses</th><th>Total</th>${p.inflation > 0 ? '<th>En € de hoy</th>' : ''}</tr></thead><tbody>${
      rows.map((r) => `<tr><td>${r.year}</td><td>${e0(r.contributed)}</td><td>${e0(r.interest)}</td><td><b>${e0(r.total)}</b></td>${p.inflation > 0 ? `<td>${e0(r.real)}</td>` : ''}</tr>`).join('')}</tbody></table>`;
    const t = num(v.target), goal = d.querySelector('.ic-goal');
    if (!t) goal.textContent = 'Escribe una cantidad y te digo cuánto aportar al mes.';
    else {
      const m = monthlyFor(t, p);
      if (m === null) goal.textContent = 'Con estos datos no se puede calcular.';
      else if (m === 0) goal.innerHTML = `Ya llegas a ${eur(t)} solo con el capital inicial. 🎉`;
      else goal.innerHTML = `Para llegar a <b>${eur(t)}</b> en ${last.year} años necesitas aportar <b>${eur(m)}/mes</b>${p.growth > 0 ? ' el primer año (y subirlo cada año)' : ''}.`;
    }
  }
  d.addEventListener('input', (e) => {
    const i = e.target.closest('[data-f]');
    if (!i) return;
    v[i.dataset.f] = i.value; save(v); draw();
  });
  d.querySelectorAll('[data-freq]').forEach((b) => { b.onclick = () => { v.freq = b.dataset.freq; save(v); draw(); }; });
  d.querySelector('[data-close]').onclick = () => d.close();
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  d.scrollTop = 0;
  draw();
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-interes]');
    if (!b) return;
    e.preventDefault();
    b.closest('dialog')?.close();
    openInteres();
  });
}
