import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newList, newItem, normDoc, mergeDocs, touch, listsOf, grouped, progress, clearDone, removeList, findPending, guessSection, validateStore } from '../lists.js';

test('secciones adivinadas por palabras', () => {
  assert.equal(guessSection('Aguacates'), 'Fruta y verdura');
  assert.equal(guessSection('Leche de avena'), 'Lácteos y huevos');
  assert.equal(guessSection('Detergente'), 'Limpieza');
  assert.equal(guessSection('Cargador del móvil'), 'Electrónica');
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

import { fixDates, whenOf, plan, dateLabel, weekStart, monthGrid, onDay, addDays } from '../lists.js';
test('fechas: normaliza, etiqueta y reparte', () => {
  assert.deepEqual(fixDates('2026-12-11', '2026-12-14'), { date: '2026-12-11', end: '2026-12-14' });
  assert.deepEqual(fixDates('2026-12-11', '2026-12-10'), { date: '2026-12-11', end: '' });
  assert.deepEqual(fixDates('basura', '2026-12-14'), { date: '', end: '' });
  assert.deepEqual(fixDates('2026-02-31', ''), { date: '', end: '' });
  assert.equal(dateLabel({ date: '2026-12-11', end: '2026-12-14' }), '11–14 dic');
  assert.equal(dateLabel({ date: '2026-12-30', end: '2027-01-02' }), '30 dic – 2 ene');
  assert.equal(dateLabel({ date: '2026-12-12', end: '' }), 'Sáb 12 dic');
  const T = '2026-12-07';
  assert.equal(whenOf({ date: '2026-12-08' }, T).text, 'Mañana');
  assert.equal(whenOf({ date: '2026-12-11' }, T).text, 'Faltan 4 días');
  assert.equal(whenOf({ date: '2026-12-07' }, T).when, 'today');
  assert.equal(whenOf({ date: '2026-12-05', end: '2026-12-09' }, T).text, 'En curso');
  assert.equal(whenOf({ date: '2026-12-01' }, T).when, 'past');
  assert.equal(whenOf({ date: '' }, T).when, 'none');
  const L = [{ id: 'a', date: '2026-12-11', created: 1 }, { id: 'b', date: '', created: 2 }, { id: 'c', date: '2026-12-01', created: 3 }, { id: 'd', date: '2026-12-08', created: 4 }];
  const p = plan(L, T);
  assert.deepEqual(p.upcoming.map((x) => x.id), ['d', 'a']);
  assert.deepEqual(p.undated.map((x) => x.id), ['b']);
  assert.deepEqual(p.past.map((x) => x.id), ['c']);
  assert.equal(weekStart('2026-12-13'), '2026-12-07');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  const g = monthGrid(2026, 11);
  assert.equal(g.length, 42); assert.equal(g[0].day, '2026-11-30'); assert.equal(g[1].day, '2026-12-01');
  assert.ok(onDay({ date: '2026-12-11', end: '2026-12-14' }, '2026-12-13'));
  assert.ok(!onDay({ date: '2026-12-11', end: '' }, '2026-12-12'));
});

import { parseBulk, bulkTitle } from '../lists.js';
test('pegar nota: viñetas, casillas, comas y cantidades', () => {
  const r = parseBulk('Compra:\n- 2 leche\n• Pan\n* huevos x6\n1. Tomates\n[x] Café\n☐ Arroz\n✅ Sal\n\n  \nAceite ✓');
  assert.deepEqual(r.map((x) => x.text), ['2 leche', 'Pan', 'huevos x6', 'Tomates', 'Café', 'Arroz', 'Sal', 'Aceite']);
  assert.deepEqual(r.filter((x) => x.done).map((x) => x.text), ['Café', 'Sal', 'Aceite']);
  assert.deepEqual(parseBulk('leche, pan; huevos').map((x) => x.text), ['leche', 'pan', 'huevos']);
  assert.deepEqual(parseBulk('   '), []);
  assert.equal(bulkTitle('Compra:\n- leche'), 'Compra');
  assert.equal(bulkTitle('# Viaje Roma\nDNI'), 'Viaje Roma');
  assert.equal(bulkTitle('leche\npan'), '');
});

test('secciones de viaje: la primera palabra manda', () => {
  assert.equal(guessSection('Jersey crema cremallera'), 'Ropa');
  assert.equal(guessSection('Crema hidratante'), 'Higiene');
  assert.equal(guessSection('Camisa marrón cuadros pana'), 'Ropa');
  assert.equal(guessSection('camisetas térmicas'), 'Ropa');
  assert.equal(guessSection('Pantalón vaquero azul oscuro'), 'Ropa');
  assert.equal(guessSection('Perfume y desodorante'), 'Higiene');
  assert.equal(guessSection('DNI'), 'Documentos');
  assert.equal(guessSection('cargador de móvil y reloj'), 'Electrónica');
  assert.equal(guessSection('Adaptador EEUU'), 'Electrónica');
  assert.equal(guessSection('Viaje NY maletas'), 'Viaje');
  assert.equal(guessSection('Zapatillas deporte'), 'Calzado');
  assert.equal(guessSection('Pan integral'), 'Panadería');
});

test('lista de viaje: documentos y ropa primero', () => {
  const docs = ['Perfume', 'DNI', 'Camisa', 'Leche'].map((n, i) => ({ ...newItem('L', n, '', i + 1), id: 'x' + i }));
  assert.deepEqual(grouped(docs, 'L').sections.map((s) => s.section), ['Documentos', 'Ropa', 'Higiene', 'Lácteos y huevos']);
});
