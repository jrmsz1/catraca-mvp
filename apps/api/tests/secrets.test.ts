import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword, verifyPassword } from '../src/identity/secrets.ts';

test('senha correta confere; errada e hash corrompido não', async () => {
  const stored = await hashPassword('segredo');
  assert.equal(await verifyPassword('segredo', stored), true);
  assert.equal(await verifyPassword('Segredo', stored), false);
  assert.equal(await verifyPassword('segredo', 'lixo'), false);
  assert.doesNotMatch(stored, /segredo/);
});

test('caractere nulo nunca confere, mesmo onde o scrypt daria a mesma chave', async () => {
  const stored = await hashPassword('segredo');
  for (const typed of ['segredo\0', 'segredo\0\0', '\0segredo', 'seg\0redo', '\0']) {
    assert.equal(await verifyPassword(typed, stored), false, JSON.stringify(typed));
  }
});

test('texto que não é Unicode válido nunca confere: em UTF-8 todos virariam o mesmo caractere', async () => {
  for (const password of ['segredo\ud800', 'segredo\ufffd']) {
    const stored = await hashPassword(password);
    for (const typed of ['segredo\ud800', 'segredo\ud801', 'segredo\udfff', 'segredo\ufffd']) {
      assert.equal(await verifyPassword(typed, stored), false, JSON.stringify(typed));
    }
  }
});

test('mesma senha gera hashes diferentes (salt)', async () => {
  assert.notEqual(await hashPassword('x'), await hashPassword('x'));
});
