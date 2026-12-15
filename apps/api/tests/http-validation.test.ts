import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asObject, requiredEmail, requiredText } from '../src/http/validation.ts';

const invalid = { statusCode: 422, code: 'invalid_request' };

test('corpo precisa ser um objeto JSON', () => {
  assert.deepEqual(asObject({ a: 1 }), { a: 1 });
  for (const body of [undefined, null, [], 'x', 1]) assert.throws(() => asObject(body), invalid);
});

test('texto obrigatório é aparado e não pode ficar vazio', () => {
  assert.equal(requiredText('  Ana '), 'Ana');
  for (const value of [undefined, null, '', ' \t\n', 1, {}]) assert.throws(() => requiredText(value), invalid);
});

test('e-mail é normalizado; formato inválido ou longo demais é recusado', () => {
  assert.equal(requiredEmail(' Ana.Maria@Example.COM '), 'ana.maria@example.com');
  for (const value of ['x', 'a@b', '@b.com', 'a@', 'a b@c.com', 'a@b@c.com', `${'a'.repeat(250)}@b.com`, null]) {
    assert.throws(() => requiredEmail(value), invalid, String(value));
  }
});
