import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGroup, nets, transfers, balance, makeSettlement, equalParts, partsOf, validateShared, validateBook, periodStats, payable } from '../shared.js';
import { memberFor, claimedIds } from '../invite.js';
import { mergeMembers } from '../sync.js';
import { mergeData, defaultData } from '../core.js';

const trio = () => createGroup('Ana', 'Luis, Eva', 'Viaje');
const spend = (s, id, payer, amount, ids) => ({ id, date: '2026-12-01', amount, place: '', category: 'Otros', payerId: payer,
  payerPct: 33, parts: equalParts(amount, ids), settle: false, updated: 1, at: 1, deleted: false });

test('reparto a partes iguales sin perder centimos', () => {
  assert.deepEqual(equalParts(10, ['a', 'b', 'c']), { a: 3.34, b: 3.33, c: 3.33 });
});

test('grupo de tres: saldos suman cero y los pagos dejan a todos en paz', () => {
  const s = trio();
  const [ana, luis, eva] = s.members.map((m) => m.id);
  s.entries.push(spend(s, '1', ana, 90, [ana, luis, eva]), spend(s, '2', luis, 30, [ana, eva]));
  assert.equal(Object.values(nets(s)).reduce((a, b) => a + b, 0), 0);
  assert.equal(balance(s), 45);
  assert.equal(periodStats(s, null).myShare, 45);
  for (const t of transfers(s)) s.entries.push(makeSettlement(s, { from: t.from, to: t.to, amount: t.amount, date: '2026-12-02', id: `p${t.from}`, now: 2 }));
  assert.deepEqual(transfers(s), []);
});

test('grupo de tres: pago parcial entre otras dos personas', () => {
  const s = trio();
  const [ana, luis, eva] = s.members.map((m) => m.id);
  s.entries.push(spend(s, '1', luis, 30, [ana, luis, eva]));
  const p = makeSettlement(s, { from: eva, to: luis, amount: 4, date: '2026-12-02' });
  s.entries.push(p);
  assert.equal(payable(s, eva, luis), 6);
  assert.equal(balance(s), -10);                           // lo mio no cambia
  assert.throws(() => makeSettlement(s, { from: eva, to: luis, amount: 6.01, date: '2026-12-02' }));
});

test('gastos antiguos de pareja no cambian al anadir una tercera persona', () => {
  const s = createGroup('Ana', 'Luis');
  s.entries.push({ id: 'v', date: '2026-12-01', amount: 20, payerId: s.members[1].id, payerPct: 50, settle: false, updated: 1, deleted: false });
  s.members.push({ id: 'eva', name: 'Eva' });
  assert.deepEqual(partsOf(s, s.entries[0]), { [s.members[1].id]: 1000, [s.meId]: 1000 });
  assert.equal(nets(s).eva, 0);
});

test('reparto invalido se descarta; grupos antiguos y lista de grupos se leen', () => {
  const s = trio();
  s.entries.push({ ...spend(s, '1', s.meId, 10, s.members.map((m) => m.id)), parts: { [s.meId]: 3 } });
  assert.equal(validateShared(JSON.parse(JSON.stringify(s))).entries.length, 0);
  assert.equal(validateBook(createGroup('a', 'b')).groups.length, 1);
  const two = validateBook({ version: 2, current: 'x', groups: [trio(), createGroup('a', 'b')] });
  assert.equal(two.groups.length, 2);
  assert.equal(two.current, two.groups[0].groupId);
});

test('cuentas y personas', () => {
  const g = { creator: 'a', members: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], uids: ['u1', 'u2'] };
  assert.equal(memberFor(g, 'u2'), '');                    // tres personas: tiene que elegir
  assert.deepEqual(claimedIds({ ...g, who: { u2: 'c' } }), ['a', 'c']);
  const merged = mergeMembers([{ id: 'a', name: 'A' }, { id: 'c', name: 'C' }], [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'B' }], ['a']);
  assert.deepEqual(merged.map((m) => m.name), ['Ana', 'C', 'B']);
});

test('un dispositivo nuevo no pisa el sueldo guardado en la nube', () => {
  const cloud = { ...defaultData(), income: 1500, investment: 200 };
  const merged = mergeData(defaultData(), cloud, false);
  assert.deepEqual([merged.income, merged.investment], [1500, 200]);
});
