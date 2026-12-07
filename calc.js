// Calculadora rápida: se abre desde el menú lateral o desde el botón junto al «+». Sin eval().

/** Calcula una expresión con + − × ÷ y %. Acepta coma o punto decimal. Devuelve número o null si no es válida. */
export function calc(expr) {
  const s = String(expr).replace(/\s+/g, '').replace(/,/g, '.').replace(/[x*]/g, '×').replace(/\//g, '÷').replace(/-/g, '−');
  let i = 0;
  const peek = () => s[i];
  function num() {
    if (peek() === '−') { i++; const v = num(); return v === null ? null : -v; }
    if (peek() === '+') { i++; return num(); }
    const m = /^\d*\.?\d+|^\d+\.?/.exec(s.slice(i));
    if (!m) return null;
    i += m[0].length;
    let v = parseFloat(m[0]);
    while (peek() === '%') { i++; v /= 100; }
    return v;
  }
  function term() {
    let v = num();
    while (v !== null && (peek() === '×' || peek() === '÷')) {
      const op = s[i++], r = num();
      if (r === null) return null;
      v = op === '×' ? v * r : v / r;
    }
    return v;
  }
  if (!s) return null;
  let v = term();
  while (v !== null && (peek() === '+' || peek() === '−')) {
    const op = s[i++], r = term();
    if (r === null) return null;
    v = op === '+' ? v + r : v - r;
  }
  if (v === null || i !== s.length || !Number.isFinite(v)) return null;
  return Math.round(v * 1e10) / 1e10;
}

/** 1234.5 -> "1.234,5" (formato español, hasta 10 decimales). */
export function fmtCalc(v) {
  return v.toLocaleString('es-ES', { maximumFractionDigits: 10 });
}

const KEYS = ['C', '⌫', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '±', '0', ',', '='];

export function openCalc() {
  if (document.querySelector('dialog.calc')) return;
  const d = document.createElement('dialog');
  d.className = 'sheet calc';
  d.innerHTML = `<div class="grab" aria-hidden="true"></div>
    <h2>Calculadora</h2>
    <div class="calc-disp"><div class="calc-expr" aria-live="polite"></div><div class="calc-res"></div></div>
    <div class="calc-keys">${KEYS.map((k) => `<button type="button" data-k="${k}" class="${/[0-9,±]/.test(k) ? '' : k === '=' ? 'eq' : 'op'}">${k}</button>`).join('')}</div>
    <div class="row"><button type="button" class="btn ghost" data-close>Cerrar</button><button type="button" class="btn primary" data-copy>Copiar resultado</button></div>`;
  let expr = '';
  const ex = d.querySelector('.calc-expr'), res = d.querySelector('.calc-res');
  const draw = () => {
    ex.textContent = expr || '0';
    const v = calc(expr);
    res.textContent = v === null || !/[+−×÷%]/.test(expr.replace(/^−/, '')) ? '' : `= ${fmtCalc(v)}`;
  };
  const isOp = (c) => '+−×÷'.includes(c);
  function press(k) {
    const last = expr.slice(-1);
    if (k === 'C') expr = '';
    else if (k === '⌫') expr = expr.slice(0, -1);
    else if (k === '=') { const v = calc(expr); if (v !== null) expr = String(v).replace('.', ',').replace('-', '−'); }
    else if (k === '±') {
      const m = /(^|[+−×÷])(−?)([\d,]*%*)$/.exec(expr);
      if (m) expr = expr.slice(0, m.index) + m[1] + (m[2] ? '' : '−') + m[3];
    } else if (isOp(k)) {
      if (!expr) { if (k === '−') expr = '−'; }
      else if (isOp(last)) expr = expr.slice(0, -1) + k;
      else expr += k;
    } else if (k === ',') {
      if (!/[\d]*,[\d]*$/.test(expr.split(/[+−×÷]/).pop())) expr += /\d$/.test(last) ? ',' : '0,';
    } else if (k === '%') { if (/\d$/.test(last)) expr += '%'; }
    else expr += k;
    draw();
  }
  d.querySelector('.calc-keys').addEventListener('click', (e) => {
    const b = e.target.closest('[data-k]');
    if (b) press(b.dataset.k);
  });
  d.addEventListener('keydown', (e) => {
    const map = { Enter: '=', '=': '=', Backspace: '⌫', Escape: null, Delete: 'C', '*': '×', x: '×', '/': '÷', '-': '−', '.': ',' };
    const k = e.key in map ? map[e.key] : e.key;
    if (k && KEYS.includes(k)) { e.preventDefault(); press(k); }
  });
  d.querySelector('[data-close]').onclick = () => d.close();
  d.querySelector('[data-copy]').onclick = async (e) => {
    const v = calc(expr);
    if (v === null) return;
    const txt = String(v).replace('.', ',');
    try { await navigator.clipboard.writeText(txt); e.currentTarget.textContent = 'Copiado ✓'; } catch { /* sin portapapeles */ }
  };
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  draw();
}

if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-calc]');
    if (!b) return;
    e.preventDefault();
    b.closest('dialog')?.close();
    openCalc();
  });
  // El botón de calculadora va junto al «+»: se muestra y se oculta con él.
  const sync = () => {
    const fab = document.getElementById('fab'), cb = document.getElementById('fabCalc');
    if (fab && cb) cb.hidden = fab.hidden;
  };
  const start = () => {
    const fab = document.getElementById('fab');
    if (!fab) return;
    new MutationObserver(sync).observe(fab, { attributes: true, attributeFilter: ['hidden'] });
    sync();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
}
