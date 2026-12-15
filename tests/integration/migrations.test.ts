import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { migrate } from '@catraca/api/infrastructure/database/migrate.ts';
import { createTestDatabase } from '../support/db.ts';

let db: Awaited<ReturnType<typeof createTestDatabase>>;
before(async () => { db = await createTestDatabase(); });
after(() => db.drop());

test('banco vazio recebe todas as migrações uma única vez, mesmo com execuções simultâneas', async () => {
  const runs = await Promise.all([migrate(db.pool), migrate(db.pool), migrate(db.pool)]);
  assert.deepEqual(runs.flat(), ['0001_foundation.sql', '0002_checkin_only_confirmed.sql']);
  assert.deepEqual(await migrate(db.pool), []);
  const { rows } = await db.pool.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`);
  assert.deepEqual(rows.map((r) => r.table_name).sort(), [
    'events', 'outbox_events', 'partner_api_keys', 'payment_attempts', 'purchase_sagas',
    'schema_migrations', 'sessions', 'tickets', 'users',
  ]);
});

test('migração aplicada e depois alterada é recusada', async () => {
  await db.pool.query(`UPDATE schema_migrations SET checksum = 'outro'`);
  await assert.rejects(migrate(db.pool), /já aplicada foi alterada/);
});
