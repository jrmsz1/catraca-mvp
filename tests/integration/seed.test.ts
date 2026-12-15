import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { verifyPassword } from '@catraca/api/identity/secrets.ts';
import { seed, SEED_USERS } from '@catraca/api/seed.ts';
import { createMigratedDatabase } from '../support/db.ts';

let db: Awaited<ReturnType<typeof createMigratedDatabase>>;
before(async () => { db = await createMigratedDatabase(); });
after(() => db.drop());

test('primeira execução cria dois organizadores, um participante e uma chave de parceiro', async () => {
  assert.deepEqual(await seed(db.pool), { users: 3, partnerKeys: 1 });
  const { rows } = await db.pool.query('SELECT role, count(*)::int AS n FROM users GROUP BY role ORDER BY role');
  assert.deepEqual(rows, [{ role: 'organizer', n: 2 }, { role: 'participant', n: 1 }]);
});

test('segunda execução não duplica nem sobrescreve dados alterados', async () => {
  const email = SEED_USERS[0]!.email;
  await db.pool.query(`UPDATE users SET name = 'Alterado' WHERE email = $1`, [email]);
  assert.deepEqual(await seed(db.pool), { users: 0, partnerKeys: 0 });
  const { rows } = await db.pool.query('SELECT name FROM users WHERE email = $1', [email]);
  assert.equal(rows[0].name, 'Alterado');
});

test('as senhas documentadas conferem com o que foi gravado', async () => {
  for (const user of SEED_USERS) {
    const { rows } = await db.pool.query('SELECT password_hash FROM users WHERE email = $1', [user.email]);
    assert.equal(await verifyPassword(user.password, rows[0].password_hash), true, user.email);
  }
});
