import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { claimMessages } from '@catraca/api/infrastructure/outbox/outbox.ts';
import { dispatchPayment, settlePayment } from '@catraca/api/infrastructure/saga/payment-saga.ts';
import { fakeGateway, type Gateway } from '@catraca/api/payments/fake-gateway.ts';
import { startApi, type Session } from '../support/http.ts';
import { buy, cancelSales, publishEvent, salesViolations } from '../support/sales.ts';

let api: Awaited<ReturnType<typeof startApi>>;
let a: Session;
let b: Session;
let p: Session;
before(async () => {
  api = await startApi();
  [a, b, p] = await Promise.all([api.login('a'), api.login('b'), api.login('participant')]);
});
after(async () => {
  const violations = await salesViolations(api.pool);
  await api.stop();
  assert.deepEqual(violations, []);
});

const INVALID = { outcome: 'invalid_for_event', message: 'Ingresso inválido para este evento' };
const CANCELLED = { outcome: 'event_cancelled', message: 'Evento cancelado' };
const NOT_CONFIRMED = { outcome: 'not_confirmed', message: 'Ingresso não confirmado' };
const USED = { outcome: 'already_used', message: 'Ingresso já utilizado' };
const ADMITTED = { outcome: 'admitted', message: 'Entrada liberada' };

const instant: Gateway = (last4) => ({ ...fakeGateway(last4), latencyMs: 0 });
const path = (event: string) => `/api/organizer/events/${event}/checkins`;
const enter = (session: Session, event: string, code: unknown) => session.call('POST', path(event), { code });
async function expectOutcome(event: string, code: string, expected: object): Promise<void> {
  const { status, body } = await enter(a, event, code);
  assert.deepEqual([status, body], [200, expected]);
}

async function pending(event: string, last4 = '0003'): Promise<string> {
  const { status, body } = await buy(p, event, last4);
  assert.equal(status, 202);
  return body.code;
}
/** Aplica o desfecho do pagamento ao ingresso pendente. */
async function pay(code: string): Promise<void> {
  const { rows: [ticket] } = await api.pool.query('SELECT id FROM tickets WHERE code = $1', [code]);
  for (const message of await claimMessages(api.pool, 1_000)) {
    if (message.payload.ticketId !== ticket.id) continue;
    await dispatchPayment(api.pool, instant, message);
    const { rows } = await api.pool.query('SELECT id FROM payment_attempts WHERE saga_id = $1', [message.aggregateId]);
    await settlePayment(api.pool, rows[0].id);
  }
  await api.pool.query(`UPDATE outbox_events SET status = 'pending', locked_by = NULL, locked_until = NULL WHERE status = 'processing'`);
}
async function paid(event: string, last4 = '0001'): Promise<string> {
  const code = await pending(event, last4);
  await pay(code);
  return code;
}
const ticketRow = async (code: string) => (await api.pool.query('SELECT * FROM tickets WHERE code = $1', [code])).rows[0];
const isUsed = async (code: string): Promise<boolean> => (await ticketRow(code)).checked_in_at !== null;

test('cada situação responde a mensagem exata, e só a entrada liberada altera o ingresso (AC-F05-01)', async () => {
  const event = await publishEvent(a, 5);
  const [confirmed, declined] = [await paid(event), await paid(event, '0002')];
  const refused = await ticketRow(declined);
  await expectOutcome(event, 'ZZZZZZZZ', INVALID);
  await expectOutcome(event, declined, NOT_CONFIRMED);
  assert.deepEqual(await ticketRow(declined), refused);

  const original = await ticketRow(confirmed);
  await expectOutcome(event, confirmed, ADMITTED);
  const admitted = await ticketRow(confirmed);
  assert.ok(admitted.checked_in_at instanceof Date);
  assert.deepEqual(admitted, { ...original, checked_in_at: admitted.checked_in_at, updated_at: admitted.updated_at });
  await expectOutcome(event, confirmed, USED);
  assert.deepEqual(await ticketRow(confirmed), admitted);

  const mine = (await p.call('GET', '/api/me/tickets')).body.find((t: any) => t.code === confirmed);
  assert.deepEqual([mine.status, mine.checkedIn], ['confirmed', true]);
});

test('ingresso pendente não entra, e entra depois de confirmado (XF-10)', async () => {
  const event = await publishEvent(a, 5);
  const code = await pending(event);
  await expectOutcome(event, code, NOT_CONFIRMED);
  assert.equal(await isUsed(code), false);
  await pay(code);
  await expectOutcome(event, code, ADMITTED);
});

test('evento cancelado recusa todos os seus ingressos e preserva o histórico de entrada (AC-F05-02, XF-11)', async () => {
  const [event, other] = [await publishEvent(a, 5), await publishEvent(a, 5)];
  const [used, unused, declined, waiting] = [await paid(event), await paid(event), await paid(event, '0002'), await pending(event)];
  const foreign = await paid(other);
  await expectOutcome(event, used, ADMITTED);
  assert.equal((await cancelSales(a, event)).status, 200);

  const codes = [used, unused, declined, waiting];
  const frozen = await Promise.all(codes.map(ticketRow));
  assert.deepEqual(frozen.map((t) => [t.status, t.checked_in_at !== null]),
    [['refunded', true], ['refunded', false], ['declined', false], ['cancelled', false]]);
  for (const code of codes) await expectOutcome(event, code, CANCELLED);
  assert.deepEqual(await Promise.all(codes.map(ticketRow)), frozen);
  // A situação "inválido para este evento" precede "evento cancelado".
  await expectOutcome(event, foreign, INVALID);
  await expectOutcome(event, 'ZZZZZZZZ', INVALID);
});

test('ingresso de outro evento é inválido, seja qual for o dono, e continua não utilizado (XF-09)', async () => {
  const [event, sibling, foreign] = [await publishEvent(a, 5), await publishEvent(a, 5), await publishEvent(b, 5)];
  for (const code of [await paid(sibling), await paid(foreign)]) {
    await expectOutcome(event, code, INVALID);
    assert.equal(await isUsed(code), false);
  }
});

test('rascunho não tem ingressos: qualquer código é inválido', async () => {
  const code = await paid(await publishEvent(a, 5));
  const { body: draft } = await a.call('POST', '/api/organizer/events', {
    name: 'Rascunho', venue: 'Bar', startsAt: '2030-01-15T21:00:00-03:00', capacity: 5, priceCents: 100,
  });
  await expectOutcome(draft.id, code, INVALID);
  assert.equal(await isUsed(code), false);
});

test('somente o dono faz check-in; aos demais, nada muda e nada é revelado (XF-08)', async () => {
  const event = await publishEvent(a, 5);
  const code = await paid(event);
  const sessions: Array<[Session, number, string]> = [[b, 404, 'not_found'], [p, 403, 'forbidden'], [api.anonymous(), 401, 'unauthorized']];
  for (const [session, status, error] of sessions) {
    const response = await enter(session, event, code);
    assert.deepEqual([response.status, response.body], [status, { error }]);
  }
  // Para quem não é dono, código que existe e código que não existe são indistinguíveis.
  assert.deepEqual((await enter(b, event, 'ZZZZZZZZ')).body, { error: 'not_found' });
  assert.deepEqual((await enter(a, 'evt_inexistente', code)).body, { error: 'not_found' });
  assert.equal(await isUsed(code), false);
});

test('código é aceito em minúsculas e com espaços ao redor', async () => {
  const event = await publishEvent(a, 5);
  const code = await paid(event);
  await expectOutcome(event, ` \t${code.toLowerCase()}  `, ADMITTED);
  await expectOutcome(event, code, USED);
});

test('código ausente, vazio ou que não é texto responde 422, depois de 401 e 403 e antes de 404', async () => {
  const event = await publishEvent(a, 5);
  const bodies = [undefined, {}, { code: '' }, { code: '  ' }, { code: 1 }, { code: null }, { code: ['ABCDEFGH'] }, [], '{"code":', 'null'];
  for (const body of bodies) {
    const { status, body: answer } = await a.call('POST', path(event), body);
    assert.deepEqual([status, answer], [422, { error: 'invalid_request' }], JSON.stringify(body));
  }
  for (const [session, status] of [[api.anonymous(), 401], [p, 403], [b, 422]] as const) {
    assert.equal((await session.call('POST', path(event), {})).status, status);
  }
});

test('código com caractere nulo é um texto que não corresponde a ingresso: inválido, e nada muda (R10)', async () => {
  const [event, cancelled] = [await publishEvent(a, 5), await publishEvent(a, 5)];
  const { body: draft } = await a.call('POST', '/api/organizer/events', {
    name: 'Rascunho', venue: 'Bar', startsAt: '2030-01-15T21:00:00-03:00', capacity: 5, priceCents: 100,
  });
  const code = await paid(event);
  const before = await ticketRow(code);
  assert.equal((await cancelSales(a, cancelled)).status, 200);
  for (const typed of ['\0', `${code}\0`, `\0${code}`, `${code.slice(0, 4)}\0${code.slice(4)}`, ` ${code}\0 `]) {
    for (const id of [event, cancelled, draft.id]) await expectOutcome(id, typed, INVALID);
    // Acesso continua decidido antes do código.
    assert.deepEqual([(await enter(b, event, typed)).status, (await enter(p, event, typed)).status, (await enter(api.anonymous(), event, typed)).status], [404, 403, 401]);
  }
  assert.deepEqual(await ticketRow(code), before);
  await expectOutcome(event, code, ADMITTED);
});
