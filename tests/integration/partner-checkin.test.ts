// XF-27 (F07-C12): o ingresso vendido pelo parceiro encontra o check-in de F05 e o cancelamento de F04.
// Pelo endereço público, com o worker real e o gateway no modo padrão.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { requireEnv } from '@catraca/api/config.ts';
import { SEED_PARTNER } from '@catraca/api/seed.ts';
import { CARDS } from '../fixtures/scenarios.ts';
import { Session } from '../support/http.ts';
import { liveLogin } from '../support/live.ts';
import { cancelSales, publishEvent } from '../support/sales.ts';

const KEY = { 'x-api-key': SEED_PARTNER.apiKey };
const partner = new Session(requireEnv('WEB_URL'));

interface Sold { ticketId: string; code: string }
async function sell(eventId: string, cardNumber: string = CARDS.approvedFast): Promise<Sold> {
  const { status, body } = await partner.call('POST', `/api/partner/events/${eventId}/purchases`, { buyerEmail: 'ana@example.com', cardNumber }, KEY);
  assert.equal(status, 202);
  return { ticketId: body.ticketId, code: body.code };
}
const lookup = async ({ ticketId }: Sold) => {
  const { status, body } = await partner.call('GET', `/api/partner/tickets/${ticketId}`, undefined, KEY);
  assert.equal(status, 200);
  return body;
};
async function confirmed(ticket: Sold): Promise<void> {
  const since = Date.now();
  while ((await lookup(ticket)).status === 'pending') {
    assert.ok(Date.now() - since < 5_000, 'ainda pendente após 5 s');
    await setTimeout(100);
  }
}
const enter = async (organizer: Session, eventId: string, { code }: Sold) => {
  const { status, body } = await organizer.call('POST', `/api/organizer/events/${eventId}/checkins`, { code });
  return [status, body];
};

const NOT_CONFIRMED = [200, { outcome: 'not_confirmed', message: 'Ingresso não confirmado' }];
const ADMITTED = [200, { outcome: 'admitted', message: 'Entrada liberada' }];
const USED = [200, { outcome: 'already_used', message: 'Ingresso já utilizado' }];
const INVALID = [200, { outcome: 'invalid_for_event', message: 'Ingresso inválido para este evento' }];
const CANCELLED = [200, { outcome: 'event_cancelled', message: 'Evento cancelado' }];

let a: Session;
let b: Session;
before(async () => { [a, b] = await Promise.all([liveLogin(0), liveLogin(1)]); });

test('ingresso do parceiro entra uma única vez, só depois de confirmado, e a consulta mostra a entrada (XF-27)', async () => {
  const event = await publishEvent(a, 2);
  const ticket = await sell(event);
  const view = { ...ticket, eventId: event, checkedIn: false };
  assert.deepEqual(await enter(a, event, ticket), NOT_CONFIRMED);
  assert.deepEqual(await lookup(ticket), { ...view, status: 'pending' });

  await confirmed(ticket);
  assert.deepEqual(await lookup(ticket), { ...view, status: 'confirmed' });

  assert.deepEqual(await enter(a, event, ticket), ADMITTED);
  const used = { ...view, status: 'confirmed', checkedIn: true };
  assert.deepEqual(await lookup(ticket), used);
  assert.deepEqual(await enter(a, event, ticket), USED);
  assert.deepEqual(await lookup(ticket), used);
});

test('outro organizador não faz check-in do ingresso do parceiro, nem pelo próprio evento', async () => {
  const [event, foreign] = [await publishEvent(a, 1), await publishEvent(b, 1)];
  const ticket = await sell(event);
  await confirmed(ticket);
  assert.deepEqual(await enter(b, event, ticket), [404, { error: 'not_found' }]);
  assert.deepEqual(await enter(b, foreign, ticket), INVALID);
  assert.equal((await lookup(ticket)).checkedIn, false);
  assert.deepEqual(await enter(a, event, ticket), ADMITTED);
});

test('cancelar o evento depois da entrada estorna o ingresso e preserva checkedIn', async () => {
  const event = await publishEvent(a, 3);
  const [used, unused] = [await sell(event), await sell(event)];
  await Promise.all([confirmed(used), confirmed(unused)]);
  const waiting = await sell(event, CARDS.approvedSlow);
  assert.deepEqual(await enter(a, event, used), ADMITTED);
  assert.equal((await cancelSales(a, event)).status, 200);

  for (const [ticket, status, checkedIn] of [[used, 'refunded', true], [unused, 'refunded', false], [waiting, 'cancelled', false]] as const) {
    assert.deepEqual(await enter(a, event, ticket), CANCELLED);
    assert.deepEqual(await lookup(ticket), { ...ticket, eventId: event, status, checkedIn });
  }
});
