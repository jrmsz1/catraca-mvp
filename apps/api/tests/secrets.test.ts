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

test('mesma senha gera hashes diferentes (salt)', async () => {
  assert.notEqual(await hashPassword('x'), await hashPassword('x'));
});
