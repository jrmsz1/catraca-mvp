import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { claimMessages } from '@catraca/api/infrastructure/outbox/outbox.ts';
import { dispatchPayment, settlePayment } from '@catraca/api/infrastructure/saga/payment-saga.ts';
import { fakeGateway, type Gateway } from '@catraca/api/payments/fake-gateway.ts';
import { startApi, type Session } from '../support/http.ts';
import { buy, cancelSales, editEvent, publishEvent, salesViolations } from '../support/sales.ts';

let api: Awaited<ReturnType<typeof startApi>>;
let a: Session;
let p: Session;
before(async () => { api = await startApi(); a = await api.login('a'); p = await api.login('participant'); });
after(async () => {
  const violations = await salesViolations(api.pool);
  await api.stop();
  assert.deepEqual(violations, []);
});

const BASE = '/api/organizer/events';
const instant: Gateway = (last4) => ({ ...fakeGateway(last4), latencyMs: 0 });
const draft = async () => (await a.call('POST', BASE, {
  name: 'Rascunho', venue: 'Bar', startsAt: '2030-01-15T21:00:00-03:00', capacity: 5, priceCents: 100,
})).body.id as string;

async function purchase(event: string, last4: string): Promise<string> {
  const { status, body } = await buy(p, event, last4);
  assert.equal(status, 202);
  return body.ticketId;
}
/** Leva os ingressos indicados ao desfecho; os demais ficam pendentes. */
async function pay(...tickets: string[]): Promise<void> {
  for (const message of await claimMessages(api.pool, 1_000)) {
    if (!tickets.includes(message.payload.ticketId as string)) continue;
    await dispatchPayment(api.pool, instant, message);
    const { rows } = await api.pool.query('SELECT id FROM payment_attempts WHERE saga_id = $1', [message.aggregateId]);
    await settlePayment(api.pool, rows[0].id);
  }
  await api.pool.query(`UPDATE outbox_events SET status = 'pending', locked_by = NULL, locked_until = NULL WHERE status = 'processing'`);
}
/** Tudo o que o cancelamento pode tocar, para provar que nada mudou. */
const snapshot = async (event: string) => (await api.pool.query(
  `SELECT to_jsonb(e) AS event, (SELECT jsonb_agg(to_jsonb(t) || to_jsonb(s) ORDER BY t.id) FROM tickets t JOIN purchase_sagas s ON s.ticket_id = t.id WHERE t.event_id = e.id) AS sales
   FROM events e WHERE e.id = $1`, [event])).rows[0];
const ticketRows = async (event: string) => (await api.pool.query(
  `SELECT t.id, t.status, t.price_cents, t.checked_in_at IS NOT NULL AS used, s.state FROM tickets t JOIN purchase_sagas s ON s.ticket_id = t.id WHERE t.event_id = $1 ORDER BY t.created_at`, [event])).rows;

test('cancelar leva confirmado a estornado e pendente a cancelado, e preserva recusado e preço (AC-F04-01)', async () => {
  const event = await publishEvent(a, 5, 5_000);
  const [confirmed, declined] = [await purchase(event, '0001'), await purchase(event, '0002')];
  await pay(confirmed, declined);
  await editEvent(a, event, { priceCents: 9_000 });
  const pending = await purchase(event, '0003');
  await api.pool.query('UPDATE tickets SET checked_in_at = now() WHERE id = $1', [confirmed]);

  const { status, body } = await cancelSales(a, event);
  assert.deepEqual([status, body.id, body.status, body.availableSeats], [200, event, 'cancelled', 0]);
  assert.deepEqual(await ticketRows(event), [
    { id: confirmed, status: 'refunded', price_cents: 5_000, used: true, state: 'approved' },
    { id: declined, status: 'declined', price_cents: 5_000, used: false, state: 'declined' },
    { id: pending, status: 'cancelled', price_cents: 9_000, used: false, state: 'cancelled' },
  ]);
  const mine = (await p.call('GET', '/api/me/tickets')).body.filter((t: any) => t.eventId === event);
  assert.deepEqual(mine.map((t: any) => t.status).sort(), ['cancelled', 'declined', 'refunded']);
});

test('rascunho não é cancelado, e cancelar de novo não altera nada (AC-F04-02)', async () => {
  const id = await draft();
  const refused = await cancelSales(a, id);
  assert.deepEqual([refused.status, refused.body], [409, { error: 'event_not_published' }]);
  assert.equal((await a.call('GET', `${BASE}/${id}`)).body.status, 'draft');

  const event = await publishEvent(a, 5);
  await pay(await purchase(event, '0001'));
  await purchase(event, '0003');
  const first = await cancelSales(a, event);
  const done = await snapshot(event);
  for (let i = 0; i < 3; i++) {
    const again = await cancelSales(a, event);
    assert.deepEqual([again.status, again.body], [200, first.body]);
  }
  assert.deepEqual(await snapshot(event), done);
});

test('evento cancelado some do público, não vende e não aceita nenhuma edição (AC-F04-03, XF-06)', async () => {
  const event = await publishEvent(a, 5);
  const visible = async () => (await api.anonymous().call('GET', '/api/events')).body.some((e: any) => e.id === event);
  assert.equal(await visible(), true);
  await cancelSales(a, event);
  assert.equal(await visible(), false);
  assert.equal((await api.anonymous().call('GET', `/api/events/${event}`)).status, 404);
  const sale = await buy(p, event);
  assert.deepEqual([sale.status, sale.body], [404, { error: 'event_not_available' }]);
  const frozen = await snapshot(event);
  for (const patch of [{ name: 'x' }, { venue: 'x' }, { capacity: 50 }, { capacity: 1 }, { priceCents: 1 }, { startsAt: '2031-01-15T21:00:00-03:00' }]) {
    const { status, body } = await editEvent(a, event, patch);
    assert.deepEqual([status, body], [409, { error: 'event_cancelled' }], JSON.stringify(patch));
  }
  assert.equal((await a.call('POST', `${BASE}/${event}/publish`)).status, 409);
  assert.deepEqual(await snapshot(event), frozen);
  const own = await a.call('GET', `${BASE}/${event}`);
  assert.deepEqual([own.status, own.body.status, own.body.capacity, own.body.availableSeats], [200, 'cancelled', 5, 0]);
});

test('somente o dono cancela; aos demais, nada muda e nada é revelado (XF-05)', async () => {
  const event = await publishEvent(a, 5, 12_345, 'Segredo de A');
  await pay(await purchase(event, '0001'));
  const original = await snapshot(event);
  const expired = await api.login('a');
  const { body: owner } = await expired.call('GET', '/api/auth/me');
  await expired.call('POST', '/api/auth/logout');
  const sessions: Array<[Session, number, string]> = [
    [await api.login('b'), 404, 'not_found'], [p, 403, 'forbidden'], [api.anonymous(), 401, 'unauthorized'], [expired, 401, 'unauthorized'],
  ];
  for (const [session, status, error] of sessions) {
    const response = await cancelSales(session, event);
    assert.deepEqual([response.status, response.body], [status, { error }]);
  }
  assert.equal(owner.role, 'organizer');
  assert.deepEqual(await snapshot(event), original);
  assert.deepEqual((await cancelSales(a, 'evt_inexistente')).body, { error: 'not_found' });
});

test('falha em qualquer passo desfaz o cancelamento inteiro', async () => {
  const event = await publishEvent(a, 5);
  await pay(await purchase(event, '0001'));
  await purchase(event, '0003');
  const original = await snapshot(event);
  await api.pool.query(`CREATE FUNCTION fail_cancel() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'falha forçada'; END $$`);
  for (const table of ['events', 'tickets', 'purchase_sagas']) {
    await api.pool.query(`CREATE TRIGGER forced AFTER UPDATE ON ${table} FOR EACH ROW EXECUTE FUNCTION fail_cancel()`);
    const { status, body } = await cancelSales(a, event);
    await api.pool.query(`DROP TRIGGER forced ON ${table}`);
    assert.deepEqual([status, body], [500, { error: 'internal_error' }], table);
    assert.deepEqual(await snapshot(event), original, table);
  }
  assert.equal((await cancelSales(a, event)).status, 200);
});

test('mensagem ainda não processada é encerrada sem cobrança, mesmo com lease vencido ou payload com defeito', async () => {
  const event = await publishEvent(a, 5);
  const [waiting, claimed, broken] = [await purchase(event, '0001'), await purchase(event, '0001'), await purchase(event, '0001')];
  await claimMessages(api.pool, 1_000); // worker que morre logo após reivindicar
  await api.pool.query(`UPDATE outbox_events SET status = 'pending', locked_by = NULL, locked_until = NULL WHERE payload->>'ticketId' = $1`, [waiting]);
  await api.pool.query(`UPDATE outbox_events SET payload = payload - 'cardLast4' WHERE payload->>'ticketId' = $1`, [broken]);
  await cancelSales(a, event);
  await api.pool.query(`UPDATE outbox_events SET locked_until = now() - interval '1 second' WHERE status = 'processing'`);
  const gateway: Gateway = () => assert.fail('o gateway não pode ser acionado depois do cancelamento');
  for (const message of await claimMessages(api.pool, 1_000)) {
    if ([waiting, claimed, broken].includes(message.payload.ticketId as string)) await dispatchPayment(api.pool, gateway, message);
  }
  const { rows } = await api.pool.query(
    `SELECT t.status, s.state, s.completed_at IS NOT NULL AS completed, o.status AS outbox, count(pa.id)::int AS charges
     FROM tickets t JOIN purchase_sagas s ON s.ticket_id = t.id JOIN outbox_events o ON o.aggregate_id = s.id LEFT JOIN payment_attempts pa ON pa.saga_id = s.id
     WHERE t.event_id = $1 GROUP BY 1, 2, 3, 4`, [event]);
  assert.deepEqual(rows, [{ status: 'cancelled', state: 'cancelled', completed: true, outbox: 'processed', charges: 0 }]);
});

test('cancelar 400 ingressos responde em muito menos de 10 s (R11)', async () => {
  const event = await publishEvent(a, 400);
  await Promise.all(Array.from({ length: 400 }, () => buy(p, event, '0003')));
  await api.pool.query(
    `WITH half AS (SELECT id FROM tickets WHERE event_id = $1 ORDER BY id LIMIT 200), paid AS (
       UPDATE purchase_sagas SET state = 'approved', completed_at = now() WHERE ticket_id IN (SELECT id FROM half))
     UPDATE tickets SET status = 'confirmed' WHERE id IN (SELECT id FROM half)`, [event]);
  const start = performance.now();
  assert.equal((await cancelSales(a, event)).status, 200);
  const elapsed = Math.round(performance.now() - start);
  const { rows } = await api.pool.query('SELECT status, count(*)::int AS n FROM tickets WHERE event_id = $1 GROUP BY 1 ORDER BY 1', [event]);
  assert.deepEqual(rows, [{ status: 'cancelled', n: 200 }, { status: 'refunded', n: 200 }]);
  console.log(`cancelamento de 400 ingressos: ${elapsed} ms`);
  assert.ok(elapsed < 2_000);
});
