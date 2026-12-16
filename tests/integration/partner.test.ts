// API de parceiros (F07) por HTTP real. O que depende do nginx está em partner-public.test.ts.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { SEED_PARTNER } from '@catraca/api/seed.ts';
import { startApi, type Session } from '../support/http.ts';
import { buy, cancelSales, editEvent, publishEvent, salesViolations } from '../support/sales.ts';

let api: Awaited<ReturnType<typeof startApi>>;
let a: Session;
let p: Session;
before(async () => { api = await startApi(); a = await api.login('a'); p = await api.login('participant'); });
after(() => api.stop());

const KEY = { 'x-api-key': SEED_PARTNER.apiKey };
/** Sem chave, vazia, errada, em outra caixa e o próprio hash guardado no banco. */
const BAD_KEYS: Array<Record<string, string>> = [
  {}, { 'x-api-key': '' }, { 'x-api-key': 'errada' }, { 'x-api-key': SEED_PARTNER.apiKey.toUpperCase() },
  { 'x-api-key': '0'.repeat(64) }, { authorization: `Bearer ${SEED_PARTNER.apiKey}` },
];

const partner = async (method: string, path: string, body?: unknown, headers: Record<string, string> = KEY) => {
  const response = await api.anonymous().call(method, `/api/partner${path}`, body, headers);
  return [response.status, response.body] as const;
};
const listed = async (id: string) => (await partner('GET', '/events'))[1].find((event: { id: string }) => event.id === id);

const ORDER = { buyerEmail: 'ana@example.com', cardNumber: '4000000000000001' };
const sell = (eventId: string, body: unknown = ORDER, headers = KEY) => partner('POST', `/events/${eventId}/purchases`, body, headers);
const ticketCount = async (): Promise<number> => (await api.pool.query('SELECT count(*)::int AS n FROM tickets')).rows[0].n;
const setStatus = (ticketId: string, status: string) => api.pool.query('UPDATE tickets SET status = $2 WHERE id = $1', [ticketId, status]);

const UNAUTHORIZED = [401, { error: 'unauthorized' }];
const INVALID = [422, { error: 'invalid_request' }];
const NOT_AVAILABLE = [404, { error: 'event_not_available' }];
const SOLD_OUT = [409, { error: 'sold_out' }];

const createDraft = async (): Promise<string> => (await a.call('POST', '/api/organizer/events', {
  name: 'Rascunho', venue: 'Bar', startsAt: '2030-01-15T21:00:00-03:00', capacity: 5, priceCents: 100,
})).body.id;

/** Um evento em cada situação que a compra distingue. */
async function eventsByState() {
  const cancelled = await publishEvent(a, 1);
  const soldOut = await publishEvent(a, 1);
  for (const event of [cancelled, soldOut]) assert.equal((await sell(event))[0], 202);
  await cancelSales(a, cancelled);
  return { onSale: await publishEvent(a, 5), draft: await createDraft(), cancelled, soldOut, missing: 'evt_inexistente' };
}

/** Corpos que o Fastify recusa ao ler e corpos que a validação recusa. */
const INVALID_BODIES: unknown[] = [
  '', '{', '{"buyerEmail":', 'null', '[]', '"x"', '1', {}, '{"__proto__":{"x":1}}',
  { cardNumber: ORDER.cardNumber }, { buyerEmail: ORDER.buyerEmail },
  { ...ORDER, cardNumber: '123' }, { ...ORDER, cardNumber: 4000000000000001 }, { ...ORDER, cardNumber: null },
  { ...ORDER, buyerEmail: 'x' }, { ...ORDER, buyerEmail: 1 }, { ...ORDER, buyerEmail: 'a\u0000@example.com' },
];

test('sem chave ou com chave inválida, as três rotas respondem 401, seja qual for o resto (AC-F07-05)', async () => {
  const { onSale, cancelled, soldOut, missing } = await eventsByState();
  const before = await ticketCount();
  const { rows } = await api.pool.query('SELECT key_hash FROM partner_api_keys');
  for (const headers of [...BAD_KEYS, { 'x-api-key': rows[0].key_hash }] as Array<typeof KEY>) {
    assert.deepEqual(await partner('GET', '/events', undefined, headers), UNAUTHORIZED);
    assert.deepEqual(await partner('GET', '/tickets/tkt_inexistente', undefined, headers), UNAUTHORIZED);
    for (const event of [onSale, cancelled, soldOut, missing]) {
      for (const body of [ORDER, ...INVALID_BODIES]) assert.deepEqual(await sell(event, body, headers), UNAUTHORIZED, JSON.stringify([event, body]));
    }
  }
  assert.equal(await ticketCount(), before);
});

test('corpo inválido responde 422 antes de qualquer situação do evento, sem criar ingresso (AC-F07-03)', async () => {
  const events = await eventsByState();
  const before = await ticketCount();
  for (const [state, event] of Object.entries(events)) {
    for (const body of INVALID_BODIES) assert.deepEqual(await sell(event, body), INVALID, JSON.stringify([state, body]));
    assert.deepEqual(await partner('POST', `/events/${event}/purchases`), INVALID, `${state}, sem corpo nem Content-Type`);
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'application/xml', 'invalido']) {
      assert.deepEqual(await sell(event, JSON.stringify(ORDER), { ...KEY, 'content-type': type } as typeof KEY), INVALID, type);
    }
  }
  assert.equal(await ticketCount(), before);
});

test('com corpo válido, a situação do evento decide entre 404, 409 e 202 (AC-F07-03)', async () => {
  const { onSale, draft, cancelled, soldOut, missing } = await eventsByState();
  for (const event of [missing, draft, cancelled]) assert.deepEqual(await sell(event), NOT_AVAILABLE, event);
  assert.deepEqual(await sell(soldOut), SOLD_OUT);
  assert.equal((await sell(onSale))[0], 202);
});

test('compra responde 202 com os campos do contrato e não se vincula a conta (AC-F07-02)', async () => {
  const event = await publishEvent(a, 5, 2_500);
  for (const buyerEmail of ['ana@example.com', 'participante@catraca.local']) {
    const [status, body] = await sell(event, { ...ORDER, buyerEmail, participantId: 'x', channel: 'web', priceCents: 1 });
    assert.equal(status, 202);
    const { ticketId, code } = body;
    assert.match(ticketId, /^tkt_/);
    assert.match(code, /^[A-Z0-9]{8}$/);
    assert.deepEqual(body, { ticketId, code, status: 'pending' });
    const { rows } = await api.pool.query('SELECT buyer_email, channel, participant_id, price_cents FROM tickets WHERE id = $1', [ticketId]);
    assert.deepEqual(rows[0], { buyer_email: buyerEmail, channel: 'partner', participant_id: null, price_cents: 2_500 });
  }
  const mine = (await p.call('GET', '/api/me/tickets')).body;
  assert.deepEqual(mine.filter((ticket: { eventId: string }) => ticket.eventId === event), []);
});

test('consulta mostra ingresso dos dois canais, em todos os status (AC-F07-04)', async () => {
  const event = await publishEvent(a, 5);
  const sold = (await sell(event))[1];
  const bought = (await buy(p, event)).body;
  for (const { ticketId, code } of [sold, bought]) {
    assert.deepEqual(await partner('GET', `/tickets/${ticketId}`), [200, { ticketId, code, eventId: event, status: 'pending', checkedIn: false }]);
    await setStatus(ticketId, 'confirmed');
  }
  assert.equal((await partner('GET', `/tickets/${sold.ticketId}`))[1].status, 'confirmed');
  const pending = (await sell(event))[1];
  await cancelSales(a, event);
  for (const [{ ticketId }, status] of [[sold, 'refunded'], [bought, 'refunded'], [pending, 'cancelled']] as const) {
    assert.equal((await partner('GET', `/tickets/${ticketId}`))[1].status, status);
  }
  assert.deepEqual(await sell(event), NOT_AVAILABLE);
});

test('consulta de ingresso inexistente responde 404; o código não serve como identificador', async () => {
  const { code } = (await sell(await publishEvent(a, 1)))[1];
  for (const id of ['tkt_inexistente', code, '%20', "'--"]) {
    assert.deepEqual(await partner('GET', `/tickets/${id}`), [404, { error: 'ticket_not_found' }], id);
  }
});

test('a sessão de um usuário não substitui a chave', async () => {
  for (const session of [a, p]) assert.equal((await session.call('GET', '/api/partner/events')).status, 401);
});

test('listagem traz só eventos à venda, com exatamente os campos do contrato (AC-F07-01, XF-17)', async () => {
  const draft = (await a.call('POST', '/api/organizer/events', {
    name: 'Jazz no Porão', venue: 'Bar', startsAt: '2030-01-15T21:00:00-03:00', capacity: 2, priceCents: 10_000,
  })).body.id;
  assert.equal(await listed(draft), undefined);
  await a.call('POST', `/api/organizer/events/${draft}/publish`);
  assert.deepEqual(await listed(draft), {
    id: draft, name: 'Jazz no Porão', startsAt: '2030-01-15T21:00:00-03:00', priceCents: 10_000, availableSeats: 2,
  });
  await editEvent(a, draft, { priceCents: 15_000, capacity: 3 });
  const { priceCents, availableSeats } = await listed(draft);
  assert.deepEqual([priceCents, availableSeats], [15_000, 3]);
  await cancelSales(a, draft);
  assert.equal(await listed(draft), undefined);
});

test('os dois canais disputam a mesma lotação, e evento esgotado continua listado com zero (XF-18)', async () => {
  const event = await publishEvent(a, 2);
  assert.equal((await buy(p, event)).status, 202);
  assert.equal((await listed(event)).availableSeats, 1);
  const [, { ticketId }] = await sell(event);
  assert.equal((await listed(event)).availableSeats, 0);
  const refused = await buy(p, event);
  assert.deepEqual([refused.status, refused.body], SOLD_OUT);
  await setStatus(ticketId, 'declined');
  assert.equal((await listed(event)).availableSeats, 1);
});

test('rota e método fora do contrato continuam 404 not_found', async () => {
  for (const [method, path] of [['GET', ''], ['GET', '/outra'], ['POST', '/events'], ['GET', '/events/x'], ['GET', '/events/x/purchases'], ['DELETE', '/tickets/x']] as const) {
    assert.deepEqual(await partner(method, path), [404, { error: 'not_found' }], `${method} ${path}`);
  }
});

test('nenhuma invariante de venda foi violada por estes cenários', async () => {
  // As mudanças diretas de status acima não passam pela Saga; alinhar antes de conferir.
  await api.pool.query(`UPDATE purchase_sagas s SET state = CASE t.status WHEN 'declined' THEN 'declined' ELSE 'approved' END, completed_at = now()
    FROM tickets t WHERE t.id = s.ticket_id AND t.status IN ('confirmed', 'refunded', 'declined')`);
  assert.deepEqual(await salesViolations(api.pool), []);
});
