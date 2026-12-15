// Corridas do cancelamento. Cada par é executado nas duas ordens, garantidas pela fila do lock do evento.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { claimMessages } from '@catraca/api/infrastructure/outbox/outbox.ts';
import { dispatchPayment, settlePayment } from '@catraca/api/infrastructure/saga/payment-saga.ts';
import { fakeGateway, type Gateway } from '@catraca/api/payments/fake-gateway.ts';
import { startPaymentWorker } from '@catraca/worker/payment-worker.ts';
import { startApi, type Session } from '../support/http.ts';
import { inLockOrder } from '../support/ordering.ts';
import { buy, cancelSales, editEvent, publishEvent, salesViolations } from '../support/sales.ts';

let api: Awaited<ReturnType<typeof startApi>>;
let a: Session;
let p: Session;
before(async () => { api = await startApi(); a = await api.login('a'); p = await api.login('participant'); });
after(async () => {
  const violations = await salesViolations(api.pool);
  const { rows } = await api.pool.query('SELECT deadlocks::int AS n FROM pg_stat_database WHERE datname = current_database()');
  await api.stop();
  assert.deepEqual(violations, []);
  assert.equal(rows[0].n, 0, 'deadlocks');
});

const instant: Gateway = (last4) => ({ ...fakeGateway(last4), latencyMs: 0 });
const statuses = async (event: string): Promise<Record<string, number>> => Object.fromEntries((await api.pool.query(
  'SELECT status, count(*)::int AS n FROM tickets WHERE event_id = $1 GROUP BY 1', [event])).rows.map((r) => [r.status, r.n]));
const saga = async (ticket: string) => (await api.pool.query(
  'SELECT state, version, completed_at IS NOT NULL AS completed FROM purchase_sagas WHERE ticket_id = $1', [ticket])).rows[0];

/** Compra com a cobrança já registrada e a resposta do gateway disponível. */
async function awaitingSettlement(last4: string) {
  const event = await publishEvent(a, 5);
  const ticket = (await buy(p, event, last4)).body.ticketId as string;
  const message = (await claimMessages(api.pool, 100)).find((m) => m.payload.ticketId === ticket)!;
  await dispatchPayment(api.pool, instant, message);
  const { rows } = await api.pool.query('SELECT id FROM payment_attempts WHERE saga_id = $1', [message.aggregateId]);
  return { event, ticket, settle: () => settlePayment(api.pool, rows[0].id) };
}

test('compra × cancelamento: quem trava primeiro decide', async () => {
  const first = await publishEvent(a, 5);
  const [sold, cancelled] = await inLockOrder(api.pool, first, [() => buy(p, first), () => cancelSales(a, first)]);
  assert.deepEqual([sold.status, cancelled.status, await statuses(first)], [202, 200, { cancelled: 1 }]);

  const second = await publishEvent(a, 5);
  const [done, refused] = await inLockOrder(api.pool, second, [() => cancelSales(a, second), () => buy(p, second)]);
  assert.deepEqual([done.status, refused.status, refused.body], [200, 404, { error: 'event_not_available' }]);
  assert.deepEqual(await statuses(second), {});
});

test('aprovação × cancelamento', async () => {
  const before = await awaitingSettlement('0001');
  await inLockOrder(api.pool, before.event, [before.settle, () => cancelSales(a, before.event)]);
  assert.deepEqual([await statuses(before.event), await saga(before.ticket)], [{ refunded: 1 }, { state: 'approved', version: 2, completed: true }]);

  const late = await awaitingSettlement('0001');
  await inLockOrder(api.pool, late.event, [() => cancelSales(a, late.event), late.settle, late.settle, late.settle]);
  assert.deepEqual([await statuses(late.event), await saga(late.ticket)], [{ cancelled: 1 }, { state: 'compensated', version: 3, completed: true }]);
});

test('recusa × cancelamento', async () => {
  const before = await awaitingSettlement('0002');
  await inLockOrder(api.pool, before.event, [before.settle, () => cancelSales(a, before.event)]);
  assert.deepEqual([await statuses(before.event), await saga(before.ticket)], [{ declined: 1 }, { state: 'declined', version: 2, completed: true }]);

  const late = await awaitingSettlement('0002');
  await inLockOrder(api.pool, late.event, [() => cancelSales(a, late.event), late.settle, late.settle]);
  assert.deepEqual([await statuses(late.event), await saga(late.ticket)], [{ cancelled: 1 }, { state: 'cancelled', version: 3, completed: true }]);
});

test('edição × cancelamento e publicação × cancelamento', async () => {
  const first = await publishEvent(a, 5);
  const [edited] = await inLockOrder(api.pool, first, [() => editEvent(a, first, { capacity: 9 }), () => cancelSales(a, first)]);
  const own = (await a.call('GET', `/api/organizer/events/${first}`)).body;
  assert.deepEqual([edited.status, own.status, own.capacity], [200, 'cancelled', 9]);

  const second = await publishEvent(a, 5);
  const [, refused] = await inLockOrder(api.pool, second, [() => cancelSales(a, second), () => editEvent(a, second, { capacity: 9 })]);
  assert.deepEqual([refused.status, refused.body], [409, { error: 'event_cancelled' }]);

  const draft = async () => (await a.call('POST', '/api/organizer/events', {
    name: 'R', venue: 'Bar', startsAt: '2030-01-15T21:00:00-03:00', capacity: 5, priceCents: 100 })).body.id as string;
  const publish = (id: string) => a.call('POST', `/api/organizer/events/${id}/publish`);
  const [third, fourth] = [await draft(), await draft()];
  const published = await inLockOrder(api.pool, third, [() => publish(third), () => cancelSales(a, third)]);
  assert.deepEqual(published.map((r) => r.body.status), ['published', 'cancelled']);
  const reversed = await inLockOrder(api.pool, fourth, [() => cancelSales(a, fourth), () => publish(fourth)]);
  assert.deepEqual(reversed.map((r) => r.body.status ?? r.body.error), ['event_not_published', 'published']);
});

test('cinco cancelamentos simultâneos têm um único efeito', async () => {
  const { event, ticket, settle } = await awaitingSettlement('0001');
  await settle();
  await buy(p, event, '0003');
  const results = await inLockOrder(api.pool, event, Array.from({ length: 5 }, () => () => cancelSales(a, event)));
  assert.deepEqual(results.map((r) => r.status), [200, 200, 200, 200, 200]);
  assert.equal(new Set(results.map((r) => r.text)).size, 1);
  assert.deepEqual([await statuses(event), (await saga(ticket)).version], [{ refunded: 1, cancelled: 1 }, 2]);
});

test('leituras durante o cancelamento veem tudo antes ou tudo depois, nunca a metade (20 rodadas)', async () => {
  let [earlier, later] = [0, 0];
  for (let round = 0; round < 20; round++) {
    const event = await publishEvent(a, 60);
    await Promise.all(Array.from({ length: 60 }, () => buy(p, event, '0003')));
    let running = true;
    const reader = (async () => {
      while (running) {
        const { rows } = await api.pool.query(
          `SELECT e.status, count(*) FILTER (WHERE t.status = 'pending')::int AS active FROM events e JOIN tickets t ON t.event_id = e.id WHERE e.id = $1 GROUP BY e.status`, [event]);
        assert.ok((rows[0].status === 'published' && rows[0].active === 60) || (rows[0].status === 'cancelled' && rows[0].active === 0), JSON.stringify(rows[0]));
        rows[0].status === 'published' ? earlier++ : later++;
      }
    })();
    await setTimeout(3);
    await cancelSales(a, event);
    await setTimeout(3);
    running = false;
    await reader;
  }
  console.log('leituras antes e depois do cancelamento:', earlier, later);
  assert.ok(earlier > 0 && later > 0);
});

test('tudo ao mesmo tempo: compras, edições, pagamentos e cancelamentos, sem deadlock nem ingresso ativo (15 rodadas)', async () => {
  const loops = [1, 2].flatMap(() => startPaymentWorker(api.pool, { gateway: (last4) => ({ ...fakeGateway(last4), latencyMs: 5 }), pollMs: 2 }));
  const totals: Record<string, number> = {};
  for (let round = 0; round < 15; round++) {
    const event = await publishEvent(a, 25);
    const responses = await Promise.all([
      ...Array.from({ length: 40 }, async (_, i) => { await setTimeout(i); return buy(p, event, i % 3 ? '0001' : '0002'); }),
      ...Array.from({ length: 5 }, async (_, i) => { await setTimeout(i * 8); return editEvent(a, event, { capacity: 25 + i }); }),
      ...Array.from({ length: 2 }, async () => { await setTimeout(20 + round * 10); return cancelSales(a, event); }),
    ]);
    assert.deepEqual(responses.filter((r) => ![200, 202, 404, 409].includes(r.status)), []);
    const final = await statuses(event);
    assert.deepEqual([final.pending, final.confirmed], [undefined, undefined]);
    for (const [status, n] of Object.entries(final)) totals[status] = (totals[status] ?? 0) + n;
  }
  const open = async () => (await api.pool.query(`SELECT count(*)::int AS n FROM purchase_sagas WHERE completed_at IS NULL AND state = 'cancelled' AND id IN (SELECT aggregate_id FROM outbox_events)
    AND created_at > now() - interval '5 minutes' AND ticket_id IN (SELECT t.id FROM tickets t JOIN events e ON e.id = t.event_id WHERE e.capacity >= 25 AND e.capacity < 30)`)).rows[0].n;
  for (let i = 0; i < 200 && (await open()) > 0; i++) await setTimeout(20);
  assert.equal(await open(), 0, 'toda Saga cancelada é concluída pelo worker');
  await Promise.all(loops.map((loop) => loop.stop()));
  console.log('ingressos ao final:', totals);
});
