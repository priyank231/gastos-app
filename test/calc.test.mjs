import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calc, fmtCalc } from '../calc.js';

test('operaciones básicas con prioridad', () => {
  assert.equal(calc('2+3×4'), 14);
  assert.equal(calc('10÷4'), 2.5);
  assert.equal(calc('12,50−2,25'), 10.25);
  assert.equal(calc('0,1+0,2'), 0.3);
});
test('porcentaje y negativos', () => {
  assert.equal(calc('200×21%'), 42);
  assert.equal(calc('−5+2'), -3);
  assert.equal(calc('3×−2'), -6);
});
test('expresiones inválidas', () => {
  assert.equal(calc(''), null);
  assert.equal(calc('2+'), null);
  assert.equal(calc('5÷0'), null);
  assert.equal(calc('abc'), null);
});
test('formato español', () => {
  assert.match(fmtCalc(1234.5), /^1\.?234,5$/);
  assert.match(fmtCalc(0.25), /^0,25$/);
});
