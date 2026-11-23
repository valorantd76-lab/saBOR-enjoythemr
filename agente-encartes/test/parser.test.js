'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { parseEncarteText } = require('../src/server/parser');

const ref = new Date(2026, 10, 20);

test('lê lista típica de encarte', () => {
  const text = `OFERTAS VÁLIDAS DE 20/11 A 23/11/2026
Arroz Tio João 5kg R$ 24,90
Feijão Carioca 1kg - 7,99
Picanha kg de R$ 79,90 por R$ 59,90
🔥 Coca-Cola 2L 2 por R$ 15,00
LEITE INTEGRAL ITALAC 1L ........ 4,49
Detergente Ypê 500ml
R$ 2,19
Cerveja Skol lata 350ml leve 12 pague 10 R$ 3,29`;
  const { items, validUntil } = parseEncarteText(text, { refDate: ref });
  assert.strictEqual(validUntil, '2026-11-23');
  assert.strictEqual(items.length, 7);
  assert.deepStrictEqual(
    items.map((i) => [i.name, i.price, i.oldPrice]),
    [
      ['Arroz Tio João 5kg', 24.9, null],
      ['Feijão Carioca 1kg', 7.99, null],
      ['Picanha kg', 59.9, 79.9],
      ['Coca-Cola 2L', 15, null],
      ['Leite Integral Italac 1l', 4.49, null],
      ['Detergente Ypê 500ml', 2.19, null],
      ['Cerveja Skol lata 350ml', 3.29, null],
    ]
  );
  assert.strictEqual(items[3].promoInfo, '2 por R$ 15,00');
  assert.match(items[6].promoInfo, /leve 12 pague 10/i);
  assert.strictEqual(items[0].unit, '5kg');
  assert.ok(items.every((i) => i.validUntil === '2026-11-23'));
});

test('ignora linhas sem preço', () => {
  const { items, skipped } = parseEncarteText('Bem-vindo ao nosso encarte!\nBanana prata kg 4,99', { refDate: ref });
  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].name, 'Banana prata kg');
  assert.strictEqual(skipped.length, 1);
});
