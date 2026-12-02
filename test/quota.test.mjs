import test from 'node:test';
import assert from 'node:assert/strict';

// quota.js usa localStorage: se simula uno mínimo
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k), get length() { return store.size; }, key: (i) => [...store.keys()][i],
};
Object.defineProperty(globalThis.localStorage, Symbol.iterator, { value: () => store.keys() });
globalThis.window = { dispatchEvent() {} };
globalThis.Event = class { constructor(t) { this.type = t; } };

const q = await import('../quota.js');

test('cuota: cuenta lecturas y escrituras y no bloquea por debajo del límite', () => {
  q.addRead(10); q.addWrite(3);
  assert.equal(q.usage().r >= 10, true);
  assert.equal(q.blocked(), false);
  assert.doesNotThrow(() => q.guard());
});

test('cuota: al pasar el límite diario se bloquea y guard() lanza un error reconocible', () => {
  q.addRead(q.limits().r);
  assert.equal(q.blocked(), true);
  assert.throws(() => q.guard(), (e) => e.code === 'quota-paused');
  assert.equal(q.statusFor({ code: 'quota-paused' }), 'paused');
});

test('cuota: statusFor distingue cuota agotada de otros errores', () => {
  store.clear();
  assert.equal(q.statusFor({ code: 'unavailable' }), 'error');
  assert.equal(q.statusFor({ code: 'resource-exhausted' }), 'paused');   // y deja el día pausado
  assert.equal(q.blocked(), true);
});
