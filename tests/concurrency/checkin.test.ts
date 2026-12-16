// Corridas do check-in. As ordens são garantidas pela fila do lock do evento; as rajadas, livres.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { checkInTicket } from '@catraca/api/checkin/check-in-ticket.ts';
import { claimMessages } from '@catraca/api/infrastructure/outbox/outbox.ts';
import { dispatchPayment, settlePayment } from '@catraca/api/infrastructure/saga/payment-saga.ts';
import { fakeGateway, type Gateway } from '@catraca/api/payments/fake-gateway.ts';
import { startApi, type Session } from '../support/http.ts';
import { inLockOrder } from '../support/ordering.ts';
import { buy, cancelSales, publishEvent, salesViolations } from '../support/sales.ts';

let api: Awaited<ReturnType<typeof startApi>>;
let a: Session;
let p: Session;
let organizerId: string;
before(async () => {
  api = await startApi();
  a = await api.login('a');
  p = await api.login('participant');
  organizerId = (await a.call('GET', '/api/auth/me')).body.id;
});
after(async () => {
  const violations = await salesViolations(api.pool);
  const { rows } = await api.pool.query('SELECT deadlocks::int AS n FROM pg_stat_database WHERE datname = current_database()');
  await api.stop();
  assert.deepEqual(violations, []);
  assert.equal(rows[0].n, 0, 'deadlocks');
});

const instant: Gateway = (last4) => ({ ...fakeGateway(last4), latencyMs: 0 });
async function enter(event: string, code: string): Promise<string> {
  const { status, body } = await a.call('POST', `/api/organizer/events/${event}/checkins`, { code });
  assert.equal(status, 200, JSON.stringify(body));
  return body.outcome;
}
const row = async (code: string) => (await api.pool.query(
  'SELECT status, checked_in_at IS NOT NULL AS used FROM tickets WHERE code = $1', [code])).rows[0];

/** Compra pendente, com a resposta do gateway disponível para ser aplicada por `settle`. */
async function awaitingSettlement(event: string) {
  const { ticketId, code } = (await buy(p, event)).body as { ticketId: string; code: string };
  const message = (await claimMessages(api.pool, 100)).find((m) => m.payload.ticketId === ticketId)!;
  await dispatchPayment(api.pool, instant, message);
  const { rows } = await api.pool.query('SELECT id FROM payment_attempts WHERE saga_id = $1', [message.aggregateId]);
  return { code, settle: () => settlePayment(api.pool, rows[0].id) };
}
async function confirmedTicket(event: string): Promise<string> {
  const { code, settle } = await awaitingSettlement(event);
  await settle();
  return code;
}

test('20 check-ins simultâneos do mesmo código liberam uma única entrada (10 rodadas)', async () => {
  for (let round = 0; round < 10; round++) {
    const event = await publishEvent(a, 5);
    const code = await confirmedTicket(event);
    const outcomes = await Promise.all(Array.from({ length: 20 }, () => enter(event, code)));
    assert.equal(outcomes.filter((o) => o === 'admitted').length, 1);
    assert.equal(outcomes.filter((o) => o === 'already_used').length, 19);
    assert.deepEqual(await row(code), { status: 'confirmed', used: true });
  }
});

test('check-in × cancelamento: quem trava primeiro decide', async () => {
  const first = await publishEvent(a, 5);
  const admitted = await confirmedTicket(first);
  const [entered, cancelled] = await inLockOrder(api.pool, first, [() => enter(first, admitted), () => cancelSales(a, first)]);
  assert.deepEqual([entered, cancelled.status], ['admitted', 200]);
  assert.deepEqual(await row(admitted), { status: 'refunded', used: true });
  assert.equal(await enter(first, admitted), 'event_cancelled');

  const second = await publishEvent(a, 5);
  const refused = await confirmedTicket(second);
  const [done, late] = await inLockOrder(api.pool, second, [() => cancelSales(a, second), () => enter(second, refused)]);
  assert.deepEqual([done.status, late], [200, 'event_cancelled']);
  assert.deepEqual(await row(refused), { status: 'refunded', used: false });
});

test('check-ins e cancelamentos disparados juntos nunca se contradizem (20 rodadas)', async () => {
  for (let round = 0; round < 20; round++) {
    const event = await publishEvent(a, 5);
    const codes = [await confirmedTicket(event), await confirmedTicket(event)];
    const attempts = codes.flatMap((code) => [code, code, code]);
    const cancelTwice = () => [cancelSales(a, event), cancelSales(a, event)];
    const cancelFirst = round % 2 ? [] : cancelTwice();
    const entering = attempts.map((code) => enter(event, code));
    const [outcomes, cancellations] = await Promise.all([
      Promise.all(entering), Promise.all(round % 2 ? cancelTwice() : cancelFirst)]);
    assert.deepEqual(cancellations.map((r) => r.status), [200, 200]);
    for (const code of codes) {
      const own = outcomes.filter((_, i) => attempts[i] === code);
      const admissions = own.filter((o) => o === 'admitted').length;
      assert.ok(own.every((o) => ['admitted', 'already_used', 'event_cancelled'].includes(o)), own.join());
      assert.ok(admissions <= 1, own.join());
      assert.deepEqual(await row(code), { status: 'refunded', used: admissions === 1 }, own.join());
      assert.equal(await enter(event, code), 'event_cancelled');
    }
  }
});

test('check-in × confirmação do pagamento: só entra depois de confirmado', async () => {
  const event = await publishEvent(a, 5);
  const early = await awaitingSettlement(event);
  const [refused] = await inLockOrder(api.pool, event, [() => enter(event, early.code), early.settle]);
  assert.equal(refused, 'not_confirmed');
  assert.deepEqual(await row(early.code), { status: 'confirmed', used: false });

  const paid = await awaitingSettlement(event);
  const [, admitted] = await inLockOrder(api.pool, event, [paid.settle, () => enter(event, paid.code)]);
  assert.equal(admitted, 'admitted');
});

test('se a escrita não altera o ingresso, a operação falha em vez de liberar a entrada', async () => {
  const event = await publishEvent(a, 5);
  const code = await confirmedTicket(event);
  await api.pool.query(`CREATE FUNCTION skip_update() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$`);
  await api.pool.query('CREATE TRIGGER skipped BEFORE UPDATE ON tickets FOR EACH ROW EXECUTE FUNCTION skip_update()');
  await assert.rejects(checkInTicket(api.pool, organizerId, event, code), /check-in não registrado/);
  await api.pool.query('DROP TRIGGER skipped ON tickets');
  assert.deepEqual(await row(code), { status: 'confirmed', used: false });
  assert.equal(await enter(event, code), 'admitted');
});
