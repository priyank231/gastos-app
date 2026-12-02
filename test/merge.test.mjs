import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeData, defaultData, validateBackup } from '../core.js';

const mk = (over) => ({ ...defaultData(), ...over });
const ex = (id, amount, date = '2026-12-01') => ({ id, date, amount, category: 'Otros', concept: id });

test('mergeData: une gastos de los dos móviles sin duplicar ni perder ninguno', () => {
  const local = mk({ expenses: [ex('a', 10), ex('b', 20)] });
  const cloud = mk({ expenses: [ex('b', 20), ex('c', 30)] });
  const m = mergeData(local, cloud);
  assert.deepEqual(m.expenses.map((e) => e.id).sort(), ['a', 'b', 'c']);
});

test('mergeData: en conflicto gana este móvil (o la nube si se pide)', () => {
  const local = mk({ expenses: [ex('a', 10)], income: 1000 });
  const cloud = mk({ expenses: [ex('a', 99)], income: 2000 });
  assert.equal(mergeData(local, cloud).expenses[0].amount, 10);
  assert.equal(mergeData(local, cloud).income, 1000);
  assert.equal(mergeData(local, cloud, true).expenses[0].amount, 99);
  assert.equal(mergeData(local, cloud, true).income, 2000);
});

test('mergeData: categorías por nombre, grandes gastos y objetivos por id; huellas sin repetir', () => {
  const local = mk({ categories: [{ name: 'Ocio', budget: 50 }], imported: ['x', 'y'], goals: [{ id: 'g1', name: 'Viaje', target: 0 }] });
  const cloud = mk({ categories: [{ name: 'Ocio', budget: 80 }, { name: 'Casa', budget: 300 }], imported: ['y', 'z'], goals: [{ id: 'g2', name: 'Coche', target: 0 }] });
  const m = mergeData(local, cloud);
  assert.equal(m.categories.length, 2);
  assert.equal(m.categories.find((c) => c.name === 'Ocio').budget, 50);
  assert.deepEqual([...m.imported].sort(), ['x', 'y', 'z']);
  assert.equal(m.goals.length, 2);
});

test('mergeData: el resultado supera validateBackup', () => {
  const m = mergeData(mk({ expenses: [ex('a', 10)] }), mk({ expenses: [ex('b', 5)] }));
  assert.equal(validateBackup(m).expenses.length, 2);
});
