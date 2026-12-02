// Interpreta el TEXTO que el OCR saca de un ticket: importe, fecha, local y categoria probable.
// Es heuristico: el OCR falla y los tickets son muy distintos. Siempre se devuelve algo revisable, nunca se guarda solo.

export const norm = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const MONEY = /(\d{1,3}(?:[.\s]\d{3})+|\d+)\s?[,.]\s?(\d{2})(?!\d)/g;

const TOTAL_RE = /\btotal\b|a\s*pagar|importe\s*(?:total|factura)?|\bsuma\b|\bpvp\b/;
const NOT_TOTAL_RE = /subtotal|sub-total|base\s*imp|\biva\b|cuota|cambio|entregad|recibid|descuento|dto\b|propina|ahorro|puntos|saldo/;
const PAY_RE = /tarjeta|visa|mastercard|efectivo|contado|bizum|credito|debito/;

function toNumber(intPart, dec) {
  const n = Number(`${intPart.replace(/[.\s]/g, '')}.${dec}`);
  return Number.isFinite(n) ? n : NaN;
}

/** Todos los importes de una linea. */
const PCT = /\d{1,3}(?:[.,]\d{1,2})?\s?%/g;
export function moneyIn(line) {
  const out = [];
  for (const m of String(line).replace(PCT, ' ').matchAll(MONEY)) {
    const n = toNumber(m[1], m[2]);
    if (n > 0 && n < 100000) out.push(n);
  }
  return out;
}

const STRONG_TOTAL = /a\s*pagar|total\s*\(?\s*eur|total\s*factura|importe\s*total|total\s*venta|total\s*compra/;
const COUNT_RE = /articulo|unidades|\buds?\b|\bitems?\b|lineas|n[ºo°]\s*\d|productos|bultos/;
const IVA_INC = /(?:iva|impuestos?)\s*(?:inc\w*|incl\w*)|con\s*iva|iva\s*\(?\s*\d{1,2}\s*%?\s*\)?\s*inc\w*/g;
const CASH_RE = /entregad|recibid|efectivo|contado|\bpago\b.*\bentrega/;
const CHANGE_RE = /cambio|devuelt|vuelta/;
const cents = (n) => Math.round(n * 100);

/**
 * Elige el importe total puntuando evidencias independientes (gana el valor con mas apoyo):
 *  - linea "TOTAL"/"A PAGAR" (no IVA, base, cuota, descuento, nº de articulos)  -> 2 (3 si es explicita)
 *  - linea del pago con tarjeta                                                    -> 2
 *  - efectivo entregado menos cambio                                               -> 2
 *  - fila de impuestos donde base + cuota = total                                  -> 3
 * Los porcentajes (21%) y los importes de lineas de IVA/base/cuota nunca cuentan como total.
 */
export function findAmount(lines) {
  const score = new Map();           // centimos -> { value, w, keyed, order }
  let order = 0;
  const add = (value, w, keyed) => {
    if (!(value > 0 && value < 100000)) return;
    const k = cents(value);
    const cur = score.get(k) || { value, w: 0, keyed: false, order: 0 };
    cur.w += w; cur.keyed = cur.keyed || keyed; cur.order = ++order;
    score.set(k, cur);
  };
  const clean = (raw) => norm(raw).replace(IVA_INC, ' ');
  let tender = 0, change = 0, itemSum = 0, items = 0;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i], l = clean(raw);
    // lineas de articulo: "1 BOC CARNE 4,50" / "2 AGUA 0,90 1,80" -> suma de importes
    if (/^\s*\d{1,3}\s+\S/.test(raw) && !TOTAL_RE.test(l) && !NOT_TOTAL_RE.test(l) && !PAY_RE.test(l) && !COUNT_RE.test(l)) {
      const iv = moneyIn(raw);
      if (iv.length && /\d[.,]\d{2}\s*(?:€|eur\w*)?\s*$/i.test(raw)) { itemSum += iv[iv.length - 1]; items++; }
    }
    // fila final de impuestos: "TOTAL  base  cuota" -> base + cuota = total pagado
    const recentTax = lines.slice(Math.max(0, i - 6), i).some((x) => /iva|base|cuota|impuesto/.test(norm(x)));
    const taxTotalRow = /^\s*total/.test(l) && recentTax && moneyIn(raw).length === 2;
    if (taxTotalRow) { const tv = moneyIn(raw); add(Math.round((tv[0] + tv[1]) * 100) / 100, 3, true); continue; }
    const bad = NOT_TOTAL_RE.test(l) || COUNT_RE.test(l);
    // fila de impuestos: base + cuota = total
    const vals = moneyIn(raw);
    const taxy = /iva|base|cuota|impuesto|tipo/.test(norm(raw)) || /iva|base|cuota|impuesto/.test(norm(lines[i - 1] || ''));
    for (let j = 0; taxy && j + 2 < vals.length; j++) {
      if (Math.abs(vals[j] + vals[j + 1] - vals[j + 2]) <= 0.02) add(vals[j + 2], 3, true);
    }
    if (CHANGE_RE.test(l) && vals.length) change = vals[vals.length - 1];
    if (CASH_RE.test(l) && vals.length) tender = vals[vals.length - 1];
    if (TOTAL_RE.test(l) && !bad) {
      let v = vals;
      const next = lines[i + 1];
      if (!v.length && next && !NOT_TOTAL_RE.test(clean(next)) && !COUNT_RE.test(clean(next))) v = moneyIn(next);   // importe en la linea siguiente
      if (v.length) add(v[v.length - 1], STRONG_TOTAL.test(l) ? 3 : 2, true);
    }
  }
  if (change > 0 && tender > change) add(Math.round((tender - change) * 100) / 100, 2, false);
  if (items >= 2) add(Math.round(itemSum * 100) / 100, 2, false);          // la suma de los articulos debe dar el total
  // El OCR a veces pierde la coma del total en letra grande ("1680"): se acepta con poco peso en lineas de total/tarjeta
  for (const raw of lines) {
    const l = clean(raw);
    if (!(TOTAL_RE.test(l) || PAY_RE.test(l)) || NOT_TOTAL_RE.test(l) || COUNT_RE.test(l) || moneyIn(raw).length) continue;
    const m = raw.replace(PCT, ' ').match(/(?:^|\s)(\d{3,5})\s*(?:€|eur\w*)?\s*$/i);
    if (m) add(Number(m[1]) / 100, 1, false);
  }
  const cashPaid = change > 0;
  for (const raw of lines) {
    const l = clean(raw);
    if (!PAY_RE.test(l) || NOT_TOTAL_RE.test(l) || COUNT_RE.test(l)) continue;
    if (cashPaid && CASH_RE.test(l)) continue;                   // el efectivo entregado no es lo que cuesta
    const v = moneyIn(raw);
    if (v.length) add(v[v.length - 1], 2, false);
  }

  if (score.size) {
    const best = [...score.values()].sort((x, y) => (y.w - x.w) || (y.order - x.order))[0];
    return { value: best.value, sure: best.keyed || best.w >= 4 };
  }
  // sin ninguna pista: el mayor importe de las lineas que no son IVA/base/cambio/etc.
  const ok = lines.filter((raw) => { const l = clean(raw); return !NOT_TOTAL_RE.test(l) && !COUNT_RE.test(l) && !CASH_RE.test(l); });
  const all = (ok.length ? ok : lines).flatMap(moneyIn);
  return all.length ? { value: Math.max(...all), sure: false } : { value: null, sure: false };
}

const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;

export function findDate(text, today = new Date()) {
  const cands = [];
  for (const m of text.matchAll(/\b(\d{1,2})\s?[\/\-.]\s?(\d{1,2})\s?[\/\-.]\s?(\d{4}|\d{2})\b/g)) {
    let [, d, mo, y] = m; d = +d; mo = +mo; y = +y;
    if (y < 100) y += 2000;
    if (d >= 1 && d <= 31 && mo >= 1 && mo <= 12 && y >= 2000 && y <= 2100) cands.push(iso(y, mo, d));
  }
  for (const m of text.matchAll(/\b(20\d{2})[\/\-.](\d{1,2})[\/\-.](\d{1,2})\b/g)) {
    const [, y, mo, d] = m;
    if (+mo >= 1 && +mo <= 12 && +d >= 1 && +d <= 31) cands.push(iso(+y, +mo, +d));
  }
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const ok = cands.filter((c) => {
    const t = Date.parse(`${c}T00:00:00Z`);
    return Number.isFinite(t) && t <= now + 86400000 && t >= now - 800 * 86400000;     // ni futuro ni muy antiguo
  });
  return ok[0] || '';
}

const LEGAL = /\b(s\.?\s?a\.?u?\.?|s\.?\s?l\.?u?\.?|s\.?\s?coop\.?|c\.?b\.?)\s*$/i;
const SKIP_PLACE = /\b(cif|nif|n\.?i\.?f|tel|telf|tlf|www|http|factura|ticket|simplificada|fecha|hora|c\/|calle|avda|avenida|plaza|c\.p|cp\b|gracias|bienvenid|operacion|terminal|caja)\b/i;

export function findPlace(lines) {
  for (const raw of lines.slice(0, 10)) {
    if (SKIP_PLACE.test(norm(raw))) continue;                      // se filtra sobre el texto original (antes de quitar "/")
    const line = raw.replace(/[^\p{L}\p{N}&.\-' ]/gu, ' ').replace(/\s+/g, ' ').trim();
    const letters = (line.match(/\p{L}/gu) || []).length;
    if (letters < 3 || line.length > 40 || letters / line.length < 0.6) continue;
    if ((line.match(/\d/g) || []).length >= 2) continue;          // numeros de calle, CP, telefonos
    const clean = line.replace(LEGAL, '').trim();
    if (clean.length < 3) continue;
    return clean.toLowerCase().replace(/(^|[\s\-'])\p{L}/gu, (c) => c.toUpperCase());
  }
  return '';
}

const RULES = [
  { re: /mercadona|carrefour|lidl|\bdia\b|alcampo|eroski|consum|aldi|supermerc|hipercor|bonpreu|ahorramas|caprabo|condis|froiz|gadis/, names: ['Súper', 'Supermercado', 'Alimentación', 'Comida'] },
  { re: /repsol|cepsa|galp|shell|\bbp\b|gasolinera|diesel|gasoleo|gasolina|estacion de servicio|ballenoil|plenergy/, names: ['Transporte', 'Gasolina', 'Coche'] },
  { re: /farmacia|parafarmacia|optica|clinica|dentista|medic/, names: ['Salud', 'Farmacia'] },
  { re: /restaurante|cafeteria|cerveceria|taberna|pizzer|burger|mcdonald|telepizza|kebab|bocadill|\bbar\b|tapas|sushi|heladeria|panaderia|starbucks|foster|vips|glovo|just eat/, names: ['Comida fuera', 'Restaurantes', 'Ocio', 'Comida'] },
  { re: /zara|h&m|primark|decathlon|pull\s?&?\s?bear|bershka|mango|ropa|calzado|el corte ingles/, names: ['Personal', 'Ropa', 'Compras'] },
  { re: /cine|teatro|entradas|ticketmaster|concierto|museo|parque/, names: ['Ocio'] },
  { re: /ikea|leroy|bricomart|bauhaus|brico|ferreteria|bazar/, names: ['Casa', 'Hogar'] },
  { re: /hotel|hostal|booking|airbnb|vueling|ryanair|renfe|aeropuerto|peaje|autopista/, names: ['Viajes', 'Transporte', 'Ocio'] },
];

/** Categoria probable entre las `available` (comparacion sin tildes ni mayusculas); '' si no hay pista. */
export function guessCategory(text, available = []) {
  const t = norm(text);
  const byNorm = new Map(available.map((a) => [norm(a), a]));
  for (const r of RULES) {
    if (!r.re.test(t)) continue;
    for (const n of r.names) if (byNorm.has(norm(n))) return byNorm.get(norm(n));
  }
  return '';
}

export function parseTicket(text, { categories = [], today = new Date() } = {}) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const a = findAmount(lines);
  const place = findPlace(lines);
  return {
    amount: a.value, amountSure: a.sure, date: findDate(String(text), today), place,
    category: guessCategory(`${place} ${lines.slice(0, 6).join(' ')}`, categories),
    empty: a.value === null && !place, raw: String(text),
  };
}
