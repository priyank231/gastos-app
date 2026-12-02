import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentShare, validateBackup, defaultData } from '../core.js';

const base = { name: 'Seguro', category: 'Otros', amount: 1200, month: 6, year: 2026, repeat: false };

test('gran gasto "ahorrar antes": 12 meses que terminan en el mes del pago (comportamiento anterior)', () => {
  const p = { ...base, spread: 12, dir: 'before' };
  assert.equal(paymentShare(p, 2025, 7), 100);        // julio 2025: primer mes
  assert.equal(paymentShare(p, 2026, 6), 100);        // junio 2026: mes del pago
  assert.equal(paymentShare(p, 2025, 6), 0);
  assert.equal(paymentShare(p, 2026, 7), 0);
});

test('gran gasto "repartir después": empieza en el mes del pago', () => {
  const p = { ...base, spread: 6, dir: 'after' };
  assert.equal(paymentShare(p, 2026, 6), 200);
  assert.equal(paymentShare(p, 2026, 11), 200);       // 6 cuotas: jun..nov
  assert.equal(paymentShare(p, 2026, 12), 0);
  assert.equal(paymentShare(p, 2026, 5), 0);
});

test('reparto en 2 meses, y en un número cualquiera', () => {
  assert.equal(paymentShare({ ...base, spread: 2, dir: 'after' }, 2026, 7), 600);
  assert.equal(paymentShare({ ...base, spread: 2, dir: 'after' }, 2026, 8), 0);
  assert.equal(paymentShare({ ...base, spread: 4, dir: 'after', amount: 1000 }, 2026, 9), 250);
});

test('se repite cada año: la ventana vuelve a abrirse el año siguiente', () => {
  const p = { ...base, spread: 3, dir: 'after', repeat: true, amount: 300 };
  assert.equal(paymentShare(p, 2027, 6), 100);
  assert.equal(paymentShare(p, 2027, 8), 100);
  assert.equal(paymentShare(p, 2027, 9), 0);
});

test('validateBackup conserva plazo libre y sentido; los antiguos quedan como "ahorrar antes"', () => {
  const raw = { ...defaultData(), payments: [
    { id: 'a', ...base, spread: 5, dir: 'after' },
    { id: 'b', ...base, spread: 12 },                  // copia antigua: sin dir
    { id: 'c', ...base, spread: 99, dir: 'after' },    // fuera de rango -> 1 mes
  ] };
  const d = validateBackup(raw);
  const by = (id) => d.payments.find((x) => x.id === id);
  assert.equal(by('a').spread, 5);
  assert.equal(by('a').dir, 'after');
  assert.equal(by('b').dir, 'before');
  assert.equal(by('b').spread, 12);
  assert.equal(by('c').spread, 1);
});

import { paymentWindow } from '../core.js';

test('paymentWindow: repartir después, cuota 3 de 6 y mes de pago', () => {
  const p = { ...base, spread: 6, dir: 'after', month: 12, year: 2026 };      // pagado en dic 2026, cuotas dic..may
  const w = paymentWindow(p, 2027, 2);
  assert.equal(w.state, 'active');
  assert.equal(w.k, 3);
  assert.equal(w.payIdx, 2026 * 12 + 11);
  assert.equal(w.end, 2027 * 12 + 4);                                         // mayo 2027
});

test('paymentWindow: ahorrar antes, el pago es el último mes de la ventana', () => {
  const p = { ...base, spread: 6, dir: 'before', month: 6, year: 2026 };      // ahorro ene..jun
  const w = paymentWindow(p, 2026, 6);
  assert.equal(w.k, 6);
  assert.equal(w.start, 2026 * 12 + 0);
  assert.equal(w.end, w.payIdx);
});

test('paymentWindow: futuro, pasado y repetición anual', () => {
  const p = { ...base, spread: 3, dir: 'after', month: 6, year: 2026 };
  assert.equal(paymentWindow(p, 2026, 1).state, 'future');
  assert.equal(paymentWindow(p, 2026, 12).state, 'past');
  const r = { ...p, repeat: true };
  assert.equal(paymentWindow(r, 2027, 7).state, 'active');                    // vuelve el año siguiente
  assert.equal(paymentWindow(r, 2027, 7).k, 2);
});
