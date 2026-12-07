import { test } from 'node:test';
import assert from 'node:assert/strict';
import { project, monthlyFor, num } from '../interes.js';

const close = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} ≈ ${b}`);

test('solo capital inicial, capitalización anual', () => {
  const r = project({ initial: 1000, monthly: 0, rate: 10, years: 2, freq: 'a' });
  close(r[1].total, 1210);
  close(r[1].interest, 210);
});
test('capitalización mensual = fórmula de renta', () => {
  const r = project({ initial: 0, monthly: 100, rate: 12, years: 1, freq: 'm' });
  close(r[0].total, 100 * ((1.01 ** 12 - 1) / 0.01));
  close(r[0].contributed, 1200);
});
test('interés 0 = suma de aportaciones; subida anual', () => {
  const r = project({ initial: 500, monthly: 100, rate: 0, years: 2, growth: 10, freq: 'm' });
  close(r[0].total, 1700);
  close(r[1].total, 1700 + 1320);
});
test('inflación da euros de hoy', () => {
  const r = project({ initial: 1000, monthly: 0, rate: 0, years: 1, inflation: 2, freq: 'a' });
  close(r[0].real, 1000 / 1.02);
});
test('objetivo: la aportación calculada llega al objetivo', () => {
  const p = { initial: 1000, rate: 7, years: 20, growth: 2, freq: 'm' };
  const m = monthlyFor(100000, p);
  const rows = project({ ...p, monthly: m });
  close(rows.at(-1).total, 100000, 0.05);
  assert.equal(monthlyFor(10, { initial: 1000, rate: 5, years: 5, freq: 'm' }), 0);
});
test('lectura de números', () => {
  assert.equal(num('1.000,50'), 1000.5);
  assert.equal(num('7'), 7);
  assert.equal(num('3.5'), 3.5);
  assert.equal(num(''), null);
  assert.equal(num('-3'), null);
});
