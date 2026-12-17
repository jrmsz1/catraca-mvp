// Executado por scripts/gate.sh com o worker parado. A fase seguinte roda depois que ele volta.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { dashboard, view } from '../support/dashboard.ts';
import { liveLogin, livePool, statusOf } from '../support/live.ts';
import { buy, publishEvent } from '../support/sales.ts';

test('sem worker, a compra é aceita e a solicitação de pagamento fica guardada', async () => {
  const pool = livePool();
  const [a, p] = [await liveLogin(0), await liveLogin(2)];
  const event = await publishEvent(a, 2, 10_000, 'Recuperação');
  const { status, body } = await buy(p, event, '0001');
  assert.equal(status, 202);
  await setTimeout(6_000);
  assert.equal(await statusOf(p, body.ticketId), 'pending');
  const { rows } = await pool.query(`SELECT status, attempts FROM outbox_events WHERE payload->>'ticketId' = $1`, [body.ticketId]);
  assert.deepEqual(rows, [{ status: 'pending', attempts: 0 }]);
  assert.deepEqual(await dashboard(a, event), view(0, 1, 0, 1, 0, 0));
  await pool.end();
});
