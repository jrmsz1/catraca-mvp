import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePurchase } from '../src/partner/validation.ts';

const invalid = { statusCode: 422, code: 'invalid_request' };
const valid = { buyerEmail: 'ana@example.com', cardNumber: '4000000000000001' };

test('corpo válido passa, com o e-mail normalizado e sem campos extras', () => {
  assert.deepEqual(parsePurchase(valid), valid);
  assert.deepEqual(parsePurchase({ ...valid, buyerEmail: ' Ana@Example.com ', channel: 'web', priceCents: 1 }), valid);
});

test('corpo que não é objeto é recusado', () => {
  for (const body of [undefined, null, [], [valid], 'x', 1, true]) assert.throws(() => parsePurchase(body), invalid);
});

test('e-mail ausente, de outro tipo ou mal formado é recusado', () => {
  for (const buyerEmail of [undefined, null, '', ' ', 'x', 'a@b', 'a b@example.com', 1, {}, ['ana@example.com'], `${'a'.repeat(250)}@example.com`]) {
    assert.throws(() => parsePurchase({ ...valid, buyerEmail }), invalid, String(buyerEmail));
  }
});

test('e-mail com caractere de controle ou texto que não vira UTF-8 é recusado em qualquer posição', () => {
  for (const char of ['\u0000', '\u0001', '\t', '\n', '\u001f', '\u007f', '\u0085', '\ud800', '\udc00']) {
    for (const buyerEmail of [`${char}ana@example.com`, `a${char}na@example.com`, `ana@exa${char}mple.com`, `ana@example.com${char}`]) {
      assert.throws(() => parsePurchase({ ...valid, buyerEmail }), invalid, JSON.stringify(buyerEmail));
    }
  }
});

test('cartão precisa ter 16 dígitos, como texto', () => {
  for (const cardNumber of [undefined, null, '', '123', '40000000000000011', '400000000000000x', '4000000000000001\n', 4000000000000001, ['4000000000000001']]) {
    assert.throws(() => parsePurchase({ ...valid, cardNumber }), invalid, String(cardNumber));
  }
});
