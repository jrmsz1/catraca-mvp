import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword, hmacTwin, isUnambiguous, verifyPassword } from '../src/identity/secrets.ts';

// Senhas longas cujo SHA-256 bruto é texto aceito, achadas por busca. Descartáveis, só para teste.
const LONG_WITH_TWIN = [
  'senha-longa-de-avaliacao-com-mais-de-sessenta-e-quatro-bytes-10-000004787899',
  'gate08-descartavel-senha-longa-para-auditoria-do-AC-F01-03-numero-25983785',
];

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

test('senha longa cujo SHA-256 é texto aceito: as duas dariam a mesma chave, e a longa é recusada', async () => {
  for (const long of LONG_WITH_TWIN) {
    const twin = hmacTwin(long)!;
    assert.ok(twin !== null && twin !== long && Buffer.byteLength(long) > 64 && Buffer.byteLength(twin) === 32);
    assert.equal(isUnambiguous(long), false, long);
    assert.equal(isUnambiguous(twin), true);
    // Quem cadastrou a curta continua entrando com ela, e só com ela.
    const stored = await hashPassword(twin);
    assert.equal(await verifyPassword(twin, stored), true);
    assert.equal(await verifyPassword(long, stored), false);
  }
});

test('senha longa comum não tem gêmea e continua valendo, inclusive com hash gravado antes desta regra', async () => {
  for (const password of ['ç'.repeat(100), 'x'.repeat(65), '🎟️'.repeat(40), 'senha antiga e longa, com mais de sessenta e quatro bytes, sem gêmea']) {
    assert.equal(hmacTwin(password), null, password);
    assert.equal(isUnambiguous(password), true, password);
  }
  // Gerado pelo secrets.ts de 472e22d, antes desta regra: o algoritmo e o formato não mudaram.
  const old = 'scrypt$62e97c7fcbb4553f39e7492f4d6284f3$771b16e1adafbc592baeb18182ef0588758917e7b797fbd1e556c137ecd41ff0';
  assert.equal(await verifyPassword('senha antiga e longa, com mais de sessenta e quatro bytes, sem gêmea', old), true);
  assert.equal(await verifyPassword('senha antiga e longa, com mais de sessenta e quatro bytes, sem gêmeo', old), false);
});

test('conta anterior à regra (0) com senha longa que tem gêmea: as duas continuam entrando, como antes (risco documentado)', async () => {
  // Gerado pelo secrets.ts de 472e22d para LONG_WITH_TWIN[0]. Sem a senha, não há como saber qual das duas foi cadastrada.
  const old = 'scrypt$d2afd4afb25b3627e73c12f065aaaee9$e5f501ceb919bb22b66039c062aa9442d74fe89ac57f472010b98f0d782d79ea';
  const [long, twin] = [LONG_WITH_TWIN[0]!, hmacTwin(LONG_WITH_TWIN[0]!)!];
  assert.equal(await verifyPassword(long, old, 0), true);
  assert.equal(await verifyPassword(twin, old, 0), true);
  assert.equal(await verifyPassword(`${long}x`, old, 0), false);
  for (const typed of [`${twin}\0`, `${long}\ud800`]) assert.equal(await verifyPassword(typed, old, 0), false, JSON.stringify(typed));
  // A mesma chave numa conta com a regra atual (1): a longa é recusada antes da derivação.
  assert.equal(await verifyPassword(long, old, 1), false);
  assert.equal(await verifyPassword(long, old), false);
});

test('mesma senha gera hashes diferentes (salt)', async () => {
  assert.notEqual(await hashPassword('x'), await hashPassword('x'));
});
