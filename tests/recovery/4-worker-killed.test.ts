// O worker foi morto (SIGKILL) com a cobrança lenta em andamento e depois reiniciado.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { dashboard, view } from '../support/dashboard.ts';
import { liveLogin, livePool, statusOf, waitOutcome } from '../support/live.ts';
import { buy, salesViolations } from '../support/sales.ts';

test('cobrança lenta sobrevive à morte do worker, sem segunda cobrança nem segundo ingresso', async () => {
  const pool = livePool();
  const [a, p] = [await liveLogin(0), await liveLogin(2)];
  const mine = (await p.call('GET', '/api/me/tickets')).body.filter((t: any) => t.eventName === 'Recuperação');
  assert.equal(mine.length, 2);
  const slow = mine[0].ticketId;
  const read = async () => (await pool.query(
    `SELECT t.status, t.created_at, s.state, s.version, count(pa.id)::int AS charges, min(pa.due_at) AS due_at, min(pa.completed_at) AS completed_at
     FROM tickets t JOIN purchase_sagas s ON s.ticket_id = t.id LEFT JOIN payment_attempts pa ON pa.saga_id = s.id
     WHERE t.id = $1 GROUP BY t.id, s.id`, [slow])).rows[0];
  const before = await read();
  assert.deepEqual([before.status, before.state, before.charges], ['pending', 'processing', 1]);
  assert.deepEqual(await dashboard(a, mine[0].eventId), view(1, 1, 0, 0, 10_000, 0));
  const { status, seconds } = await waitOutcome(p, slow, before.created_at.getTime(), 50);
  assert.equal(status, 'confirmed');
  const after = await read();
  assert.deepEqual([after.state, after.version, after.charges, after.due_at], ['approved', 2, 1, before.due_at]);
  assert.deepEqual(await dashboard(a, mine[0].eventId), view(2, 0, 0, 0, 20_000, 0));
  console.log(`cobrança lenta concluída ${seconds.toFixed(1)} s após a compra, com o worker morto no meio`);
  assert.equal((await buy(p, mine[0].eventId, '0001')).status, 409);

  // O evento cancelado enquanto o worker estava morto: a aprovação tardia só gera compensação.
  const cancelled = (await p.call('GET', '/api/me/tickets')).body.find((t: any) => t.eventName === 'Cancelado sem worker');
  const saga = async () => (await pool.query('SELECT state, completed_at IS NOT NULL AS completed FROM purchase_sagas WHERE ticket_id = $1', [cancelled.ticketId])).rows[0];
  for (let i = 0; i < 120 && !(await saga()).completed; i++) await setTimeout(100);
  assert.deepEqual(await saga(), { state: 'compensated', completed: true });
  assert.equal(await statusOf(p, cancelled.ticketId), 'cancelled');
  assert.deepEqual(await dashboard(a, cancelled.eventId), view(0, 0, 0, 0, 0, 0)); // compensação não é estorno
  assert.deepEqual(await salesViolations(pool), []);
  await pool.end();
});
