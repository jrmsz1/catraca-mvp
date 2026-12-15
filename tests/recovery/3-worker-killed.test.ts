// O worker foi morto (SIGKILL) com a cobrança lenta em andamento e depois reiniciado.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveLogin, livePool, waitOutcome } from '../support/live.ts';
import { buy, salesViolations } from '../support/sales.ts';

test('cobrança lenta sobrevive à morte do worker, sem segunda cobrança nem segundo ingresso', async () => {
  const pool = livePool();
  const p = await liveLogin(2);
  const mine = (await p.call('GET', '/api/me/tickets')).body.filter((t: any) => t.eventName === 'Recuperação');
  assert.equal(mine.length, 2);
  const slow = mine[0].ticketId;
  const read = async () => (await pool.query(
    `SELECT t.status, t.created_at, s.state, s.version, count(pa.id)::int AS charges, min(pa.due_at) AS due_at, min(pa.completed_at) AS completed_at
     FROM tickets t JOIN purchase_sagas s ON s.ticket_id = t.id LEFT JOIN payment_attempts pa ON pa.saga_id = s.id
     WHERE t.id = $1 GROUP BY t.id, s.id`, [slow])).rows[0];
  const before = await read();
  assert.deepEqual([before.status, before.state, before.charges], ['pending', 'processing', 1]);
  const { status, seconds } = await waitOutcome(p, slow, before.created_at.getTime(), 50);
  assert.equal(status, 'confirmed');
  const after = await read();
  assert.deepEqual([after.state, after.version, after.charges, after.due_at], ['approved', 2, 1, before.due_at]);
  console.log(`cobrança lenta concluída ${seconds.toFixed(1)} s após a compra, com o worker morto no meio`);
  assert.equal((await buy(p, mine[0].eventId, '0001')).status, 409);
  assert.deepEqual(await salesViolations(pool), []);
  await pool.end();
});
