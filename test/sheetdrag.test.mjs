import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { shouldClose } from '../sheetdrag.js';

test('deslizar la hoja: lejos o rápido cierra, un roce no', () => {
  assert.equal(shouldClose(160, 0, 700), true);
  assert.equal(shouldClose(60, 0.8, 700), true);
  assert.equal(shouldClose(60, 0.1, 700), false);
  assert.equal(shouldClose(20, 2, 700), false);
  assert.equal(shouldClose(0, 2, 700), false);
  assert.equal(shouldClose(80, 0, 240), true);          // hoja pequeña: basta con un 30 %
});

test('todos los archivos importados por la app están en la copia sin conexión', () => {
  const root = new URL('../', import.meta.url);
  const sw = fs.readFileSync(new URL('sw.js', root), 'utf8');
  for (const f of fs.readdirSync(root).filter((n) => n.endsWith('.js') && n !== 'sw.js')) assert.ok(sw.includes(`'${f}'`), f);
});
