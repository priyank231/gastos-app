import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTicket, moneyIn, findAmount, findDate, findPlace, guessCategory } from '../ticket.js';

const today = new Date(2026, 10, 19);

test('moneyIn: formatos espanoles y ruido del OCR', () => {
  assert.deepEqual(moneyIn('TOTAL  42,50 EUR'), [42.5]);
  assert.deepEqual(moneyIn('1.234,56'), [1234.56]);
  assert.deepEqual(moneyIn('12 ,50'), [12.5]);
  assert.deepEqual(moneyIn('Ref 123456 caja 3'), []);
  assert.deepEqual(moneyIn('3,5 kg x 2,10'), [2.1]);
});

const MERCADONA = `MERCADONA, S.A.
A-46103834
C/ MAYOR 12  46001 VALENCIA
TELEFONO: 960 000 000
17/11/2026 18:42  OP: 123456
DESCRIPCION P. UNIT IMPORTE
1 LECHE ENTERA 0,89 0,89
2 PAN BARRA 0,60 1,20
1 AGUA 6X1,5L 2,25 2,25
TOTAL (EUR) 42,50
TARJETA BANCARIA 42,50
ENTREGADO 50,00
CAMBIO 7,50
IVA 10% BASE 38,64 CUOTA 3,86`;

test('parseTicket: supermercado completo', () => {
  const r = parseTicket(MERCADONA, { categories: ['Vivienda', 'Súper', 'Ocio'], today });
  assert.equal(r.amount, 42.5);
  assert.equal(r.amountSure, true);
  assert.equal(r.date, '2026-11-17');
  assert.equal(r.place, 'Mercadona');
  assert.equal(r.category, 'Súper');
});

test('importe: ignora subtotal, IVA, entregado y cambio', () => {
  const lines = ['SUBTOTAL 38,64', 'TOTAL IVA 3,86', 'TOTAL A PAGAR 42,50', 'ENTREGADO 100,00', 'CAMBIO 57,50'];
  assert.deepEqual(findAmount(lines), { value: 42.5, sure: true });
});

test('importe en la linea siguiente a TOTAL', () => {
  assert.deepEqual(findAmount(['Bar Pepe', 'TOTAL', '18,60 EUR']), { value: 18.6, sure: true });
});

test('sin palabra TOTAL: usa el pago con tarjeta y marca duda', () => {
  const r = findAmount(['Cafe 1,50', 'Tostada 2,40', 'VISA 3,90', 'CAMBIO 0,00']);
  assert.deepEqual(r, { value: 3.9, sure: false });
});

test('sin pista: el mayor importe, con duda; sin importes: null', () => {
  assert.deepEqual(findAmount(['x 1,00', 'y 7,25']), { value: 7.25, sure: false });
  assert.deepEqual(findAmount(['hola', 'mundo']), { value: null, sure: false });
});

test('fechas: varios formatos, anio de 2 cifras, descarta futuro y absurdos', () => {
  assert.equal(findDate('Fecha 05-11-26 12:30', today), '2026-11-05');
  assert.equal(findDate('2026/11/03', today), '2026-11-03');
  assert.equal(findDate('3.11.2026', today), '2026-11-03');
  assert.equal(findDate('31/12/2030', today), '');          // futuro
  assert.equal(findDate('40/13/2026', today), '');          // invalida
  assert.equal(findDate('sin fecha', today), '');
  assert.equal(findDate('99/99/9999 y luego 10/11/2026', today), '2026-11-10');
});

test('local: salta CIF, direccion y telefono; quita S.A./S.L.', () => {
  assert.equal(findPlace(['A-46103834', 'C/ MAYOR 12', 'BAR EL SOL, S.L.', 'TOTAL 5,00']), 'Bar El Sol');
  assert.equal(findPlace(['12345', '---', '987']), '');
  assert.equal(findPlace(['FACTURA SIMPLIFICADA', 'LIDL SUPERMERCADOS S.A.U.']), 'Lidl Supermercados');
});

test('categoria: respeta las categorias disponibles y no inventa', () => {
  assert.equal(guessCategory('REPSOL ESTACION', ['Transporte', 'Ocio']), 'Transporte');
  assert.equal(guessCategory('REPSOL ESTACION', ['Ocio']), '');
  assert.equal(guessCategory('Farmacia Lopez', ['salud']), 'salud');
  assert.equal(guessCategory('Restaurante La Casa', ['Comida fuera', 'Ocio']), 'Comida fuera');
  assert.equal(guessCategory('Tienda cualquiera', ['Ocio']), '');
});

test('ticket vacio o ilegible no revienta', () => {
  const r = parseTicket('', { today });
  assert.equal(r.empty, true);
  assert.equal(r.amount, null);
  assert.equal(parseTicket('@@## ??', { today }).empty, true);
});

test('importe: no confunde el tipo de IVA (21%) ni la cuota con el total', () => {
  assert.equal(findAmount(['Menu 18,00', 'IVA 10% 1,64', 'Base imponible 16,36', 'TOTAL 18,00']).value, 18);
  assert.equal(findAmount(['TOTAL IVA 21,00 %', 'TOTAL 100,00']).value, 100);
  assert.deepEqual(moneyIn('IVA 21,00% cuota 3,15'), [3.15]);
});

test('importe: "TOTAL (IVA incluido)" cuenta como total', () => {
  assert.equal(findAmount(['Cafe 1,50', 'Bocata 4,20', 'TOTAL (IVA incluido) 5,70', 'IVA 10% 0,52']).value, 5.7);
});

test('importe: fila de impuestos base + cuota = total', () => {
  const r = findAmount(['Tipo Base Cuota Total', 'IVA 21% 33,06 6,94 40,00', 'Gracias']);
  assert.deepEqual(r, { value: 40, sure: true });
});

test('importe: efectivo entregado menos cambio, ignorando el nº de articulos', () => {
  const r = findAmount(['TOTAL ARTICULOS 12,00', 'EFECTIVO 50,00', 'CAMBIO 7,50']);
  assert.equal(r.value, 42.5);
});

test('importe: sin TOTAL no elige el IVA ni el cambio aunque sean mayores', () => {
  assert.equal(findAmount(['Pan 1,20', 'Leche 0,90', 'IVA 10% 99,00', 'CAMBIO 80,00']).value, 1.2);
});

test('importe: varios TOTAL, gana el apoyado por el pago con tarjeta', () => {
  assert.equal(findAmount(['TOTAL SIN DTO 45,00', 'TOTAL 40,00', 'TARJETA 40,00']).value, 40);
});

const MERCA2 = `MERCADONA, S.A.
A-46103834
CR CARDENAL VTE. ENRIQUE Y TARANCON, 1
12530 BORRIANA/BURRIANA
01/12/2026 14:09 OP:0655732
FACTURA SIMPLIFICADA: 3730-019-688292
Descripción P. Unit Imp.(€)
1 BOC CARNE CON TOMATE 4,50
2 AGUA SIN GAS FRIO 0,90 1,80
1 YAKISOBA 4,50
1 +PROTEINAS COCO 1,50
1 MAC BOLOÑESA 4,50`;
const TAIL = `IVA BASE IMPONIBLE (€) CUOTA (€)
4% 1,44 0,06
10% 13,91 1,39
TOTAL 15,35 1,45
TARJ. BANCARIA: **** **** **** 3148
Importe: 16,80 € MASTERCARD`;

test('ticket Mercadona real: total completo', () => {
  assert.equal(parseTicket(`${MERCA2}\nTOTAL (€) 16,80\nTARJETA BANCARIA 16,80\n${TAIL}`, { today: new Date(2026, 11, 2) }).amount, 16.8);
});

test('ticket Mercadona: si el OCR pierde la linea TOTAL, salen 16,80 por suma de articulos y fila de impuestos (no 4,50)', () => {
  const r = parseTicket(`${MERCA2}\n${TAIL}`, { today: new Date(2026, 11, 2) });
  assert.equal(r.amount, 16.8);
});

test('ticket Mercadona: solo articulos y la fila TOTAL de impuestos', () => {
  const r = parseTicket(`${MERCA2}\nIVA 4% 1,44 0,06\nTOTAL 15,35 1,45`, { today: new Date(2026, 11, 2) });
  assert.equal(r.amount, 16.8);
});

test('ticket: el OCR pierde la coma del total ("1680")', () => {
  assert.equal(findAmount(['1 PAN 4,50', '1 LECHE 12,30', 'TOTAL (€) 1680']).value, 16.8);
});

test('ticket: solo articulos sin nada mas, suma en vez del mayor', () => {
  assert.equal(findAmount(['1 BOC 4,50', '2 AGUA 0,90 1,80', '1 YAKISOBA 4,50']).value, 10.8);
});

test('local: etiqueta explicita, marca conocida, sufijo legal y dominio web', () => {
  assert.equal(findPlace(['TICKET 0001', 'Comercio: CAFETERIA LA PLAZA S.L.', 'Importe 3,20']), 'Cafeteria La Plaza');
  assert.equal(findPlace(['Gracias por su visita', 'C/ Mayor 12', 'PANADERIA HORNO SAN JUAN', 'TEL 960 000 000']), 'Panaderia Horno San Juan');
  assert.equal(findPlace(['  *** ', 'FERRETERIA GARCIA E HIJOS S.L.', 'CIF B12345678', 'Fecha 01/12/2026']), 'Ferreteria Garcia E Hijos');
  assert.equal(findPlace(['Ticket 33', 'www.tiendaverde.com', 'Total 8,00']), 'Tiendaverde');
});

test('local: ignora direccion, telefono, CIF, fecha y palabras de ticket', () => {
  assert.equal(findPlace(['FACTURA SIMPLIFICADA', 'CR CARDENAL ENRIQUE Y TARANCON 1', '12530 BORRIANA', 'TEL: 964 000 000', 'PELUQUERIA MARI CARMEN']), 'Peluqueria Mari Carmen');
  assert.equal(findPlace(['01/12/2026 14:09', 'OP: 0655732', 'Terminal 12']), '');
});

test('local: una cabecera en mayusculas arriba gana a una linea suelta de abajo', () => {
  assert.equal(findPlace(['BAR EL RINCON', 'Menu del dia', 'Cafe solo', 'Gracias']), 'Bar El Rincon');
});

test('categorías nuevas del compartido: Regalos y Salud por ticket', async () => {
  const { SHARED_CATS } = await import('../shared.js');
  for (const c of ['Compras', 'Regalos', 'Salud']) assert.ok(SHARED_CATS.includes(c));
  assert.equal(guessCategory('Floristeria Rosa', SHARED_CATS), 'Regalos');
  assert.equal(guessCategory('Farmacia Centro', SHARED_CATS), 'Salud');
  assert.equal(guessCategory('Zara Valencia', SHARED_CATS), 'Compras');
});
