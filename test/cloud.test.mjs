import test from 'node:test';
import assert from 'node:assert/strict';
import { splitChunks, joinChunks } from '../cloud.js';
import { errMsg } from '../account.js';

test('splitChunks/joinChunks: ida y vuelta sin perder ni un caracter (con tildes y emojis)', () => {
  const txt = JSON.stringify({ a: 'áéíóúñ€😀'.repeat(50_000), b: [1, 2, 3] });
  const parts = splitChunks(txt, 300_000);
  assert.ok(parts.length > 1);
  assert.ok(parts.every((p) => p.length <= 300_000));
  assert.equal(joinChunks(parts), txt);
});

test('splitChunks: texto vacio o corto da un solo trozo', () => {
  assert.deepEqual(splitChunks(''), ['']);
  assert.deepEqual(splitChunks('abc'), ['abc']);
});

test('errMsg: mensajes en castellano y por defecto', () => {
  assert.match(errMsg({ code: 'auth/invalid-credential' }), /incorrectos/);
  assert.match(errMsg({ code: 'auth/email-already-in-use' }), /ya tiene cuenta/);
  assert.match(errMsg({ code: 'auth/weak-password' }), /corta/);
  assert.match(errMsg({}), /Inténtalo/);
});
