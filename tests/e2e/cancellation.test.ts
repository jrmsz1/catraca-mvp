// Passos 12 a 14 do Fluxo do avaliador, com as rotas que já existem, no modo padrão e sem acelerar nada.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { liveLogin, livePool, statusOf, waitOutcome } from '../support/live.ts';
import { buy, cancelSales, editEvent, publishEvent } from '../support/sales.ts';
import { EVALUATOR_EVENTS } from '../fixtures/scenarios.ts';

test('E3: cancelar durante pagamento lento estorna o confirmado, cancela o pendente, e nada volta atrás', async () => {
  const pool = livePool();
  const [a, p] = [await liveLogin(0), await liveLogin(2)];
  const { name, capacity, priceCents } = EVALUATOR_EVENTS.E3;
  const event = await publishEvent(a, capacity, priceCents, name);
  const started = Date.now();
  const at = () => `${((Date.now() - started) / 1000).toFixed(1)}s`;
  const t5 = (await buy(p, event, '0003')).body.ticketId;
  const late = (await buy(p, event, '0004')).body.ticketId;
  const t6 = (await buy(p, event, '0001')).body.ticketId;
  assert.equal((await waitOutcome(p, t6, started, 5)).status, 'confirmed');
  const log = [`T6 confirmado em ${at()}`];
  await setTimeout(3_000);
  assert.equal(await statusOf(p, t5), 'pending');

  const request = performance.now();
  assert.equal((await cancelSales(a, event)).status, 200);
  const seen = [await statusOf(p, t5), await statusOf(p, late), await statusOf(p, t6)];
  const elapsed = Math.round(performance.now() - request);
  assert.deepEqual(seen, ['cancelled', 'cancelled', 'refunded']);
  log.push(`cancelado em ${at()}, estados visíveis após ${elapsed} ms`);
  assert.ok(elapsed < 10_000);
  assert.equal((await buy(p, event, '0001')).status, 404);
  assert.equal((await editEvent(a, event, { name: 'x' })).status, 409);
  assert.ok(!(await a.call('GET', '/api/events')).body.some((e: { id: string }) => e.id === event));

  await setTimeout(46_000 - (Date.now() - started));
  assert.deepEqual([await statusOf(p, t5), await statusOf(p, late), await statusOf(p, t6)], ['cancelled', 'cancelled', 'refunded']);
  const { rows } = await pool.query(
    `SELECT s.ticket_id, s.state, pa.planned_outcome, pa.status FROM purchase_sagas s JOIN payment_attempts pa ON pa.saga_id = s.id WHERE s.ticket_id = ANY($1)`, [[t5, late]]);
  const result = Object.fromEntries(rows.map((r) => [r.ticket_id, [r.planned_outcome, r.status, r.state]]));
  assert.deepEqual(result, { [t5]: ['approved', 'settled', 'compensated'], [late]: ['declined', 'settled', 'cancelled'] });
  console.log(`E3: ${log.join('; ')}; conferido de novo em ${at()}`);
  await pool.end();
});
