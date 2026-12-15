// Exercita os serviços reais do Compose, com a seed que a própria subida carregou.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { requireEnv } from '@catraca/api/config.ts';
import { createPool } from '@catraca/api/infrastructure/database/pool.ts';

const pool = createPool(requireEnv('DATABASE_URL'), 1);
after(() => pool.end());

test('API responde health consultando o banco', async () => {
  const response = await fetch(`${requireEnv('API_URL')}/api/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
});

test('worker responde health e declara que ainda não há consumidor', async () => {
  const response = await fetch(requireEnv('WORKER_URL'));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', consumers: [] });
});

test('web serve a aplicação e encaminha /api para a API', async () => {
  const base = requireEnv('WEB_URL');
  assert.match(await (await fetch(base)).text(), /<div id="app">/);
  assert.equal((await fetch(`${base}/api/health`)).status, 200);
});

test('a subida deixa exatamente uma cópia de cada registro da seed', async () => {
  const { rows } = await pool.query(
    'SELECT (SELECT count(*)::int FROM users) AS users, (SELECT count(*)::int FROM partner_api_keys) AS keys',
  );
  assert.deepEqual(rows[0], { users: 3, keys: 1 });
});
