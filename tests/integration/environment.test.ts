// Exercita os serviços reais do Compose, com a seed que a própria subida carregou.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { requireEnv } from '@catraca/api/config.ts';
import { createPool } from '@catraca/api/infrastructure/database/pool.ts';
import { SEED_USERS } from '@catraca/api/seed.ts';

const pool = createPool(requireEnv('DATABASE_URL'), 1);
after(() => pool.end());

test('API responde health consultando o banco', async () => {
  const response = await fetch(`${requireEnv('API_URL')}/api/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
});

test('worker responde health com os dois laços de pagamento ativos', async () => {
  const response = await fetch(requireEnv('WORKER_URL'));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: 'ok', consumers: ['payment-dispatch', 'payment-settlement'], stalled: 0,
  });
});

test('web serve a aplicação e encaminha /api para a API', async () => {
  const base = requireEnv('WEB_URL');
  assert.match(await (await fetch(base)).text(), /<div id="app">/);
  assert.equal((await fetch(`${base}/api/health`)).status, 200);
});

test('pelo endereço público, URL malformada e corpo grande demais mantêm o formato de erro da API', async () => {
  const base = requireEnv('WEB_URL');
  const huge = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'x'.repeat(1_100_000) }) };
  for (const response of [await fetch(`${base}/api/auth/%FF`), await fetch(`${base}/api/auth/login`, huge)]) {
    assert.equal(response.status, 422);
    assert.deepEqual(await response.json(), { error: 'invalid_request' });
  }
});

test('a subida deixa exatamente uma cópia de cada registro da seed', async () => {
  // Participantes criados pela interface convivem com a seed; organizador só nasce nela (R13).
  const { rows } = await pool.query(
    `SELECT (SELECT count(*)::int FROM users WHERE email = ANY($1)) AS users, (SELECT count(*)::int FROM partner_api_keys) AS keys,
            (SELECT count(*)::int FROM users WHERE role = 'organizer') AS organizers`,
    [SEED_USERS.map((user) => user.email)],
  );
  assert.deepEqual(rows[0], { users: 3, keys: 1, organizers: 2 });
});
