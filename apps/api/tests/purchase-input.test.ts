import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardLast4 } from '../src/payments/card.ts';
import { newTicketCode } from '../src/tickets/code.ts';

test('cartão precisa ter exatamente 16 dígitos, como texto', () => {
  assert.equal(cardLast4('4000000000000001'), '0001');
  for (const value of ['400000000000001', '40000000000000001', '400000000000000a', '4000 0000 0000 0001', '4000000000000001\n', '٤٠٠٠٠٠٠٠٠٠٠٠٠٠٠١', '', 4000000000000001, null, undefined]) {
    assert.throws(() => cardLast4(value), { statusCode: 422, code: 'invalid_request' }, String(value));
  }
});

test('código tem 8 caracteres do alfabeto sem ambiguidades e não se repete em 20 mil sorteios', () => {
  const codes = Array.from({ length: 20_000 }, newTicketCode);
  assert.ok(codes.every((code) => /^[A-HJ-NP-Z2-9]{8}$/.test(code)));
  assert.equal(new Set(codes).size, codes.length);
});
