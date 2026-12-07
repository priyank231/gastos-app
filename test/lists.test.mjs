import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newList, newItem, normDoc, mergeDocs, touch, listsOf, grouped, progress, clearDone, removeList, findPending, guessSection, validateStore } from '../lists.js';

test('secciones adivinadas por palabras', () => {
  assert.equal(guessSection('Aguacates'), 'Fruta y verdura');
  assert.equal(guessSection('Leche de avena'), 'Lácteos y huevos');
  assert.equal(guessSection('Detergente'), 'Limpieza');
  assert.equal(guessSection('Cargador del móvil'), 'Viaje');
  assert.equal(guessSection('Algo raro'), 'Otros');
});

test('crear lista y productos, progreso y agrupado', () => {
  const l = newList('Compra', '🛒', 'me', 1);
  const a = newItem(l.id, 'Plátanos', 'me', 2);
  const b = newItem(l.id, 'Detergente', 'me', 3);
  const c = newItem(l.id, 'Pan', 'me', 4);
  touch(c, { done: true }, 5);
  const docs = [l, a, b, c];
  assert.deepEqual(progress(docs, l.id), { done: 1, total: 3 });
  const g = grouped(docs, l.id);
  assert.deepEqual(g.sections.map((s) => s.section), ['Fruta y verdura', 'Limpieza']);
  assert.equal(g.done[0].name, 'Pan');
  assert.equal(listsOf(docs).length, 1);
});

test('merge: gana lo más nuevo y el empate es igual en todos los móviles', () => {
  const l = newList('Casa', '🏠', 'me', 10);
  const older = { ...l, name: 'Vieja', updated: 5 };
  assert.equal(mergeDocs([l], [older]).docs[0].name, 'Casa');
  const newer = { ...l, name: 'Nueva', updated: 20 };
  assert.equal(mergeDocs([l], [newer]).docs[0].name, 'Nueva');
  const x = { ...l, name: 'X', updated: 30 }, y = { ...l, name: 'Y', updated: 30 };
  assert.equal(mergeDocs([x], [y]).docs[0].name, mergeDocs([y], [x]).docs[0].name);
});

test('touch siempre avanza aunque el reloj vaya atrasado', () => {
  const l = newList('A', '📝', 'me', 100);
  touch(l, { name: 'B' }, 50);
  assert.equal(l.updated, 101);
});

test('vaciar cogidos y borrar lista son marcas', () => {
  const l = newList('Compra', '🛒', 'me', 1);
  const a = newItem(l.id, 'Pan', 'me', 2); touch(a, { done: true }, 3);
  const b = newItem(l.id, 'Leche', 'me', 4);
  const docs = [l, a, b];
  assert.equal(clearDone(docs, l.id, 10).length, 1);
  assert.equal(progress(docs, l.id).total, 1);
  assert.equal(removeList(docs, l.id, 20).length, 2);
  assert.equal(listsOf(docs).length, 0);
});

test('no duplica un pendiente con el mismo nombre', () => {
  const l = newList('Compra', '🛒', 'me', 1);
  const a = newItem(l.id, 'Plátanos', 'me', 2);
  assert.equal(findPending([l, a], l.id, ' plátanos ').id, a.id);
});

test('normDoc rechaza basura y validateStore limpia', () => {
  assert.equal(normDoc({ id: 'a/b', kind: 'list' }), null);
  assert.equal(normDoc({ id: 'x', kind: 'item' }), null);
  const d = normDoc({ id: 'i1', kind: 'item', listId: 'l1', name: 'x'.repeat(200), qty: 500, section: 'Nada' });
  assert.equal(d.name.length, 80); assert.equal(d.qty, 99); assert.equal(d.section, 'Otros');
  const s = validateStore({ spaces: { me: { docs: [{ id: 'l1', kind: 'list', name: 'A' }], dirty: ['l1', 'zz'] }, 'mal/clave': {} } });
  assert.deepEqual(Object.keys(s.spaces), ['me']);
  assert.deepEqual(s.spaces.me.dirty, ['l1']);
});
