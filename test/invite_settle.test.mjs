import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inviteLink, inviteMessage, parseInvite, memberFor } from '../invite.js';
import { createGroup, partnerOf, balance, debt, makeSettlement, settlements, history, validateShared } from '../shared.js';
import { historyRows, HIST_HEADER, SETTLE_HEADER } from '../exportxl.js';

const GID = '123e4567-e89b-12d3-a456-426614174000';
const KEY = '9b2d1c3e-1111-4222-8333-444455556666';

test('invitacion: enlace, mensaje de WhatsApp y codigo suelto', () => {
  const link = inviteLink('https://x.io/gastos-app/#viejo', GID, KEY);
  assert.equal(link, `https://x.io/gastos-app/#unirse=${GID}~${KEY}`);
  assert.deepEqual(parseInvite(link), { groupId: GID, key: KEY });
  assert.deepEqual(parseInvite(inviteMessage(link, 'Ana')), { groupId: GID, key: KEY });
  assert.deepEqual(parseInvite(link.replace('~', '%7E')), { groupId: GID, key: KEY });
  assert.deepEqual(parseInvite(`  ${GID} `), { groupId: GID, key: '' });
  assert.equal(parseInvite('hola'), null);
});

test('invitacion: quien soy segun la cuenta', () => {
  const g = { creator: 'a', members: [{ id: 'a' }, { id: 'b' }], uids: ['u1', 'u2'] };
  assert.equal(memberFor(g, 'u1'), 'a');
  assert.equal(memberFor(g, 'u2'), 'b');
});

function withExpense() {
  const s = createGroup('Ana', 'Luis');
  s.entries.push({ id: 'g1', date: '2026-12-01', amount: 100, place: 'Super', category: 'Súper', note: '',
    payerId: s.meId, payerPct: 50, settle: false, updated: 1, at: 1, by: s.meId, deleted: false });
  return s;
}

test('liquidar una parte y luego el resto', () => {
  const s = withExpense();
  const luis = partnerOf(s).id;
  assert.deepEqual(debt(s), { amount: 50, from: luis, to: s.meId });
  s.entries.push(makeSettlement(s, { amount: 20, date: '2026-12-02', method: 'Bizum', now: 2, id: 'p1' }));
  assert.equal(balance(s), 30);
  s.entries.push(makeSettlement(s, { amount: 30, date: '2026-12-03', now: 3, id: 'p2' }));
  assert.equal(debt(s), null);
  const list = settlements(s);
  assert.deepEqual(list.map((x) => [x.entry.amount, x.debtBefore, x.rest]), [[30, 30, 0], [20, 50, 30]]);
  assert.equal(list[1].entry.payerId, luis);
  assert.equal(list[1].entry.by, s.meId);
});

test('liquidar: rechaza importes no validos', () => {
  const s = withExpense();
  for (const amount of [0, -1, 50.01, NaN, null]) assert.throws(() => makeSettlement(s, { amount, date: '2026-12-02' }));
  assert.throws(() => makeSettlement(createGroup('a', 'b'), { amount: 1, date: '2026-12-02' }));
});

test('liquidar cuando debo yo: pago yo y queda en paz', () => {
  const s = createGroup('Ana', 'Luis');
  s.entries.push({ ...withExpense().entries[0], payerId: partnerOf(s).id, amount: 10.01 });
  const p = makeSettlement(s, { amount: debt(s).amount, date: '2026-12-02' });
  assert.equal(p.payerId, s.meId);
  s.entries.push(p);
  assert.equal(balance(s), 0);
});

test('el registro del pago sobrevive a guardar y cargar', () => {
  const s = withExpense();
  s.entries.push(makeSettlement(s, { amount: 12.5, date: '2026-12-02', method: 'Efectivo', note: 'parte', now: 99 }));
  const e = validateShared(JSON.parse(JSON.stringify(s))).entries[1];
  assert.deepEqual([e.method, e.by, e.at, e.debtBefore, e.note], ['Efectivo', s.meId, 99, 50, 'parte']);
});

test('historial y Excel: incluye lo borrado sin que cuente', () => {
  const s = withExpense();
  s.entries.push(makeSettlement(s, { amount: 20, date: '2026-12-02', method: 'Bizum', now: 2, id: 'p1' }));
  s.entries.push({ ...s.entries[0], id: 'g2', amount: 999, deleted: true, delBy: s.meId, at: 3 });
  assert.equal(history(s).at(-1).balance, 30);
  const r = historyRows(s);
  assert.equal(r.history.length, 3);
  for (const row of r.history) assert.equal(row.length, HIST_HEADER.length);
  assert.equal(r.settlements[0].length, SETTLE_HEADER.length);
  assert.ok(r.history.some((row) => row[12] === 'Borrado por Ana'));
  assert.equal(r.summary.at(-1)[1], 30);
  assert.equal(r.summary[0][1], 100);
});
