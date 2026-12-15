// Outbox, Saga e worker contra PostgreSQL real. O gateway tem latência reduzida por parâmetro;
// o modo padrão é exercitado em tests/e2e e tests/recovery, com o worker do Compose.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { claimMessages, releaseMessage, type ClaimedMessage } from '@catraca/api/infrastructure/outbox/outbox.ts';
import { dispatchPayment, listDuePayments, postponeSettlement, settlePayment } from '@catraca/api/infrastructure/saga/payment-saga.ts';
import { fakeGateway, type Gateway } from '@catraca/api/payments/fake-gateway.ts';
import { withTransaction } from '@catraca/api/infrastructure/database/transaction.ts';
import { lockEvent } from '@catraca/api/tickets/occupancy.ts';
import { checkHealth } from '@catraca/worker/health.ts';
import { startLoop } from '@catraca/worker/loop.ts';
import { startPaymentWorker } from '@catraca/worker/payment-worker.ts';
import { startApi, type Session } from '../support/http.ts';
import { buy, cancelFixture, publishEvent, salesViolations } from '../support/sales.ts';

let api: Awaited<ReturnType<typeof startApi>>;
let a: Session;
let p: Session;
before(async () => { api = await startApi(); a = await api.login('a'); p = await api.login('participant'); });
after(async () => {
  const violations = await salesViolations(api.pool);
  await api.stop();
  assert.deepEqual(violations, []);
});

/** Mesmo desfecho do gateway do produto, sem a espera. */
const instant: Gateway = (last4) => ({ ...fakeGateway(last4), latencyMs: 0 });

async function purchase(last4: string, capacity = 5) {
  const event = await publishEvent(a, capacity);
  const { status, body } = await buy(p, event, last4);
  assert.equal(status, 202);
  return { event, ticket: body.ticketId as string };
}
async function claimOnly(ticket: string, leaseMs?: number): Promise<ClaimedMessage> {
  const message = (await claimMessages(api.pool, 100, leaseMs)).find((m) => m.payload.ticketId === ticket);
  assert.ok(message, 'mensagem não reivindicada');
  return message;
}
async function state(ticket: string) {
  const { rows } = await api.pool.query(
    `SELECT t.status AS ticket, s.state AS saga, s.version, s.completed_at IS NOT NULL AS completed, o.status AS outbox, o.attempts,
            (SELECT count(*)::int FROM payment_attempts pa WHERE pa.saga_id = s.id) AS charges
     FROM tickets t JOIN purchase_sagas s ON s.ticket_id = t.id JOIN outbox_events o ON o.aggregate_id = s.id WHERE t.id = $1`, [ticket]);
  return rows[0];
}
const chargeOf = async (ticket: string): Promise<string> =>
  (await api.pool.query('SELECT pa.id FROM payment_attempts pa JOIN purchase_sagas s ON s.id = pa.saga_id WHERE s.ticket_id = $1', [ticket])).rows[0].id;
const expireLeases = () => api.pool.query(`UPDATE outbox_events SET locked_until = now() - interval '1 second' WHERE status = 'processing'`);
const resend = (ticket: string) =>
  api.pool.query(`UPDATE outbox_events SET status = 'pending', processed_at = NULL WHERE payload->>'ticketId' = $1`, [ticket]);
async function settled(ticket: string, last4Gateway = instant) {
  await dispatchPayment(api.pool, last4Gateway, await claimOnly(ticket));
  await settlePayment(api.pool, await chargeOf(ticket));
}

test('aprovado confirma; recusado libera a vaga (R08)', async () => {
  const approved = await purchase('0001', 1);
  await settled(approved.ticket);
  assert.deepEqual(await state(approved.ticket), {
    ticket: 'confirmed', saga: 'approved', version: 2, completed: true, outbox: 'processed', attempts: 1, charges: 1,
  });
  assert.equal((await buy(p, approved.event)).status, 409);
  const declined = await purchase('0002', 1);
  assert.equal((await buy(p, declined.event)).status, 409);
  await settled(declined.ticket);
  assert.deepEqual([(await state(declined.ticket)).ticket, (await state(declined.ticket)).saga], ['declined', 'declined']);
  assert.equal((await buy(p, declined.event)).status, 202);
});

test('despacho só registra a cobrança: o ingresso segue pendente e nada vence antes da hora', async () => {
  const { ticket } = await purchase('0003');
  await dispatchPayment(api.pool, fakeGateway, await claimOnly(ticket));
  const charge = await chargeOf(ticket);
  assert.ok(!(await listDuePayments(api.pool, 100)).includes(charge));
  await settlePayment(api.pool, charge); // chamada prematura não antecipa a resposta do gateway
  const current = await state(ticket);
  assert.deepEqual([current.ticket, current.saga, current.completed], ['pending', 'processing', false]);
});

test('queda depois da reivindicação: o lease vence e outro worker conclui', async () => {
  const { ticket } = await purchase('0001');
  const dead = await claimOnly(ticket);
  assert.ok(!(await claimMessages(api.pool, 100)).some((m) => m.id === dead.id), 'lease vigente é respeitado');
  await expireLeases();
  const alive = await claimOnly(ticket);
  assert.equal(alive.attempts, 2);
  await dispatchPayment(api.pool, instant, alive);
  await assert.rejects(dispatchPayment(api.pool, instant, dead), /lease da mensagem perdido/);
  await releaseMessage(api.pool, dead, new Error('atrasado'));
  const current = await state(ticket);
  assert.deepEqual([current.outbox, current.saga, current.version, current.charges], ['processed', 'processing', 1, 1]);
});

test('quem perdeu o lease não deixa efeito, mesmo chegando antes do novo dono', async () => {
  const { ticket } = await purchase('0001');
  const dead = await claimOnly(ticket);
  await expireLeases();
  const alive = await claimOnly(ticket);
  await assert.rejects(dispatchPayment(api.pool, instant, dead), /lease/);
  assert.deepEqual([(await state(ticket)).charges, (await state(ticket)).saga], [0, 'requested']);
  await dispatchPayment(api.pool, instant, alive);
  assert.equal((await state(ticket)).charges, 1);
});

test('queda depois do efeito e antes do commit desfaz tudo, e a repetição conclui', async () => {
  const { ticket } = await purchase('0001');
  const message = await claimOnly(ticket);
  // Falha no último comando de cada transação, depois de todos os efeitos.
  await api.pool.query(`CREATE FUNCTION crash() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'queda'; END $$`);
  const crashing = async (table: string, condition: string, work: () => Promise<void>) => {
    await api.pool.query(`CREATE TRIGGER crash BEFORE UPDATE ON ${table} FOR EACH ROW WHEN (${condition}) EXECUTE FUNCTION crash()`);
    await assert.rejects(work(), /queda/);
    await api.pool.query(`DROP TRIGGER crash ON ${table}`);
  };
  await crashing('outbox_events', `NEW.status = 'processed'`, () => dispatchPayment(api.pool, instant, message));
  assert.deepEqual([(await state(ticket)).charges, (await state(ticket)).saga], [0, 'requested']);
  await dispatchPayment(api.pool, instant, message);
  const charge = await chargeOf(ticket);
  await crashing('payment_attempts', `NEW.status = 'settled'`, () => settlePayment(api.pool, charge));
  assert.deepEqual([(await state(ticket)).ticket, (await state(ticket)).saga], ['pending', 'processing']);
  await settlePayment(api.pool, charge);
  assert.equal((await state(ticket)).ticket, 'confirmed');
});

test('entrega e desfecho repetidos não mudam nada (AC-F03-09)', async () => {
  for (const last4 of ['0001', '0002']) {
    const { event, ticket } = await purchase(last4, 2);
    await settled(ticket);
    const done = await state(ticket);
    await resend(ticket);
    await dispatchPayment(api.pool, instant, await claimOnly(ticket));
    const charge = await chargeOf(ticket);
    await Promise.all(Array.from({ length: 5 }, () => settlePayment(api.pool, charge)));
    const { attempts, ...again } = await state(ticket);
    assert.equal(attempts, 2);
    assert.deepEqual({ ...again, attempts: 1 }, done);
    const { body } = await api.anonymous().call('GET', `/api/events/${event}`);
    assert.equal(body.availableSeats, last4 === '0001' ? 1 : 2);
  }
});

test('duas entregas e vários desfechos simultâneos produzem uma cobrança e uma transição', async () => {
  for (let round = 0; round < 10; round++) {
    const { ticket } = await purchase('0001');
    const first = await claimOnly(ticket);
    await expireLeases();
    const second = await claimOnly(ticket);
    await Promise.allSettled([first, second].map((message) => dispatchPayment(api.pool, instant, message)));
    const charge = await chargeOf(ticket);
    await Promise.all(Array.from({ length: 8 }, () => settlePayment(api.pool, charge)));
    const { ticket: status, version, charges } = await state(ticket);
    assert.deepEqual([status, version, charges], ['confirmed', 2, 1]);
  }
});

test('evento cancelado durante o pagamento: resposta tardia não muda o ingresso (cancelamento por fixture)', async () => {
  for (const [last4, saga] of [['0001', 'compensated'], ['0002', 'cancelled']] as const) {
    const { event, ticket } = await purchase(last4);
    await dispatchPayment(api.pool, instant, await claimOnly(ticket));
    await cancelFixture(api.pool, event);
    assert.equal((await state(ticket)).completed, false);
    const charge = await chargeOf(ticket);
    await settlePayment(api.pool, charge);
    const late = await state(ticket);
    assert.deepEqual([late.ticket, late.saga, late.completed, late.version], ['cancelled', saga, true, 3]);
    await settlePayment(api.pool, charge);
    assert.deepEqual(await state(ticket), late);
  }
});

test('evento cancelado antes do despacho: Saga conclui sem cobrar', async () => {
  const { event, ticket } = await purchase('0001');
  await cancelFixture(api.pool, event);
  await dispatchPayment(api.pool, instant, await claimOnly(ticket));
  const current = await state(ticket);
  assert.deepEqual([current.ticket, current.saga, current.completed, current.charges, current.outbox], ['cancelled', 'cancelled', true, 0, 'processed']);
});

test('confirmado e depois estornado continua estornado se tudo for repetido', async () => {
  const { event, ticket } = await purchase('0001');
  await settled(ticket);
  await cancelFixture(api.pool, event);
  const refunded = await state(ticket);
  assert.deepEqual([refunded.ticket, refunded.saga], ['refunded', 'approved']);
  await resend(ticket);
  await dispatchPayment(api.pool, instant, await claimOnly(ticket));
  const charge = await chargeOf(ticket);
  await api.pool.query(`UPDATE payment_attempts SET status = 'scheduled', completed_at = NULL WHERE id = $1`, [charge]);
  await settlePayment(api.pool, charge);
  assert.deepEqual({ ...(await state(ticket)), attempts: 1 }, refunded);
});

test('desfecho e cancelamento simultâneos sempre terminam coerentes (30 rodadas)', async () => {
  const outcomes: Record<string, number> = {};
  for (let round = 0; round < 30; round++) {
    const { event, ticket } = await purchase(round % 2 ? '0001' : '0002');
    await dispatchPayment(api.pool, instant, await claimOnly(ticket));
    const charge = await chargeOf(ticket);
    // Rodadas alternadas em que o cancelamento sai antes, junto e depois, para que as duas ordens aconteçam.
    const cancel = () => cancelFixture(api.pool, event);
    const settle = () => settlePayment(api.pool, charge);
    const orders = [() => [cancel(), settle()], () => [settle(), cancel()], () => [settle(), setTimeout(8).then(cancel)]];
    await Promise.all(orders[Math.floor(round / 2) % orders.length]!());
    const { ticket: status, saga, completed } = await state(ticket);
    assert.ok(completed);
    assert.ok(['refunded/approved', 'cancelled/compensated', 'declined/declined', 'cancelled/cancelled'].includes(`${status}/${saga}`), `${status}/${saga}`);
    outcomes[`${status}/${saga}`] = (outcomes[`${status}/${saga}`] ?? 0) + 1;
  }
  console.log('desfechos com cancelamento simultâneo:', outcomes);
});

test('mensagem com defeito volta à fila com espera crescente, guarda o erro e é denunciada no health', async () => {
  const { ticket } = await purchase('0001');
  await api.pool.query(`UPDATE outbox_events SET payload = payload - 'cardLast4', created_at = now() - interval '2 minutes' WHERE payload->>'ticketId' = $1`, [ticket]);
  const [dispatch, settlement] = startPaymentWorker(api.pool, { gateway: instant, pollMs: 20 });
  const read = async () => (await api.pool.query(
    `SELECT status, attempts, last_error, extract(epoch FROM available_at - now())::float AS wait FROM outbox_events WHERE payload->>'ticketId' = $1`, [ticket])).rows[0];
  await setTimeout(400);
  const first = await read();
  assert.deepEqual([first.status, first.attempts, first.last_error], ['pending', 1, 'mensagem sem os dígitos do cartão']);
  assert.ok(first.wait > 0 && first.wait <= 1);
  assert.deepEqual(await checkHealth(api.pool, [dispatch!, settlement!]), {
    status: 'degraded', consumers: ['payment-dispatch', 'payment-settlement'], stalled: 1,
  });
  await api.pool.query(`UPDATE outbox_events SET payload = payload || '{"cardLast4": "0001"}' WHERE payload->>'ticketId' = $1`, [ticket]);
  await setTimeout(1_500);
  assert.equal((await state(ticket)).ticket, 'confirmed');
  await Promise.all([dispatch!.stop(), settlement!.stop()]);
});

test('desfecho que falha é adiado sem mudar o vencimento, e conclui depois', async () => {
  const { ticket } = await purchase('0001');
  await dispatchPayment(api.pool, instant, await claimOnly(ticket));
  const charge = await chargeOf(ticket);
  const read = async () => (await api.pool.query('SELECT due_at, attempts, last_error, available_at > now() AS postponed FROM payment_attempts WHERE id = $1', [charge])).rows[0];
  const { due_at } = await read();
  await postponeSettlement(api.pool, charge, new Error('banco ocupado'));
  assert.deepEqual(await read(), { due_at, attempts: 1, last_error: 'banco ocupado', postponed: true });
  assert.ok(!(await listDuePayments(api.pool, 100)).includes(charge));
  await setTimeout(1_100);
  assert.ok((await listDuePayments(api.pool, 100)).includes(charge));
  await settlePayment(api.pool, charge);
  assert.equal((await state(ticket)).ticket, 'confirmed');
});

test('dois workers concorrentes concluem 60 compras sem duplicar nem perder', async () => {
  const event = await publishEvent(a, 60);
  const workers = [1, 2].flatMap(() => startPaymentWorker(api.pool, { gateway: instant, pollMs: 10 }));
  const bought = await Promise.all(Array.from({ length: 60 }, (_, i) => buy(p, event, i % 3 ? '0001' : '0002')));
  assert.ok(bought.every((r) => r.status === 202));
  const summary = async () => (await api.pool.query(
    `SELECT t.status, s.version, count(*)::int AS n, count(pa.id)::int AS charges FROM tickets t JOIN purchase_sagas s ON s.ticket_id = t.id
     LEFT JOIN payment_attempts pa ON pa.saga_id = s.id WHERE t.event_id = $1 GROUP BY 1, 2 ORDER BY 1`, [event])).rows;
  for (let i = 0; i < 100 && (await summary()).some((r) => r.status === 'pending'); i++) await setTimeout(50);
  await Promise.all(workers.map((loop) => loop.stop()));
  assert.deepEqual(await summary(), [
    { status: 'confirmed', version: 2, n: 40, charges: 40 }, { status: 'declined', version: 2, n: 20, charges: 20 },
  ]);
});

test('evento com lock preso não impede o pagamento de outro evento', async () => {
  const [stuck, free] = [await purchase('0001'), await purchase('0001')];
  const loops = startPaymentWorker(api.pool, { gateway: instant, pollMs: 10 });
  await withTransaction(api.pool, async (client) => {
    await lockEvent(client, stuck.event);
    await setTimeout(800);
    assert.equal((await state(free.ticket)).ticket, 'confirmed');
    assert.equal((await state(stuck.ticket)).ticket, 'pending');
  });
  await setTimeout(300);
  assert.equal((await state(stuck.ticket)).ticket, 'confirmed');
  await Promise.all(loops.map((loop) => loop.stop()));
});

test('laço sobrevive a erro, para ao ser encerrado e nunca roda duas voltas ao mesmo tempo', async () => {
  let [runs, active, overlapped] = [0, 0, false];
  const loop = startLoop('teste', 5, async () => {
    overlapped ||= ++active > 1;
    await setTimeout(5);
    active--;
    if (++runs % 2) throw new Error('falha de teste');
    return { handled: 0, limit: 10 };
  });
  await setTimeout(150);
  await loop.stop();
  const total = runs;
  assert.ok(total > 3 && !overlapped && active === 0);
  await setTimeout(50);
  assert.equal(runs, total);
});
