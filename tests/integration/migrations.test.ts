import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { migrate } from '@catraca/api/infrastructure/database/migrate.ts';
import { createTestDatabase } from '../support/db.ts';

let db: Awaited<ReturnType<typeof createTestDatabase>>;
before(async () => { db = await createTestDatabase(); });
after(() => db.drop());

test('banco vazio recebe todas as migrações uma única vez, mesmo com execuções simultâneas', async () => {
  const runs = await Promise.all([migrate(db.pool), migrate(db.pool), migrate(db.pool)]);
  assert.deepEqual(runs.flat(), ['0001_foundation.sql', '0002_checkin_only_confirmed.sql', '0003_password_rule.sql']);
  assert.deepEqual(await migrate(db.pool), []);
  const { rows } = await db.pool.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`);
  assert.deepEqual(rows.map((r) => r.table_name).sort(), [
    'events', 'outbox_events', 'partner_api_keys', 'payment_attempts', 'purchase_sagas',
    'schema_migrations', 'sessions', 'tickets', 'users',
  ]);
});

test('0003 marca as contas que já existiam com a regra 0 e as novas com a regra 1', async () => {
  const fresh = await createTestDatabase();
  try {
    const dir = new URL('../../apps/api/migrations/', import.meta.url);
    await fresh.pool.query('CREATE TABLE schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
    for (const name of ['0001_foundation.sql', '0002_checkin_only_confirmed.sql']) {
      const sql = await readFile(new URL(name, dir), 'utf8');
      await fresh.pool.query(sql);
      await fresh.pool.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [name, createHash('sha256').update(sql).digest('hex')]);
    }
    await fresh.pool.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ('usr_antes', 'Antes', 'antes@example.com', 'x', 'participant')`);
    assert.deepEqual(await migrate(fresh.pool), ['0003_password_rule.sql']);
    await fresh.pool.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ('usr_depois', 'Depois', 'depois@example.com', 'x', 'participant')`);
    const { rows } = await fresh.pool.query('SELECT id, password_rule FROM users ORDER BY id');
    assert.deepEqual(rows, [{ id: 'usr_antes', password_rule: 0 }, { id: 'usr_depois', password_rule: 1 }]);
    await assert.rejects(fresh.pool.query(`UPDATE users SET password_rule = 2`), /check/i);
  } finally {
    await fresh.drop();
  }
});

test('migração aplicada e depois alterada é recusada', async () => {
  await db.pool.query(`UPDATE schema_migrations SET checksum = 'outro'`);
  await assert.rejects(migrate(db.pool), /já aplicada foi alterada/);
});
