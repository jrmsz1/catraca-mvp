import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { purchaseTicket } from '@catraca/api/tickets/purchase-ticket.ts';
import { getTicketView, getTicketViewByCode } from '@catraca/api/tickets/views.ts';
import { startApi, type Session } from '../support/http.ts';
import { buy, cancelFixture, editEvent, publishEvent, salesViolations } from '../support/sales.ts';

let api: Awaited<ReturnType<typeof startApi>>;
let a: Session;
let p: Session;
before(async () => { api = await startApi(); a = await api.login('a'); p = await api.login('participant'); });
after(() => api.stop());

const count = async (table: string): Promise<number> => (await api.pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;
const SALES_TABLES = ['tickets', 'purchase_sagas', 'outbox_events'];
const counts = () => Promise.all(SALES_TABLES.map(count));
const setStatus = (ticketId: string, status: string) => api.pool.query('UPDATE tickets SET status = $2 WHERE id = $1', [ticketId, status]);
const seats = async (id: string) => (await api.anonymous().call('GET', `/api/events/${id}`)).body.availableSeats;

async function signup(name: string): Promise<{ session: Session; id: string; email: string }> {
  const session = api.anonymous();
  const { body } = await session.call('POST', '/api/auth/signup', { name, email: `${name}@example.com`, password: 'senha-forte-1' });
  return { session, id: body.id, email: body.email };
}

test('compra responde 202 pendente, ocupa vaga e grava ingresso, Saga e Outbox juntos (AC-F03-01, 02, 07)', async () => {
  const event = await publishEvent(a, 2);
  const { status, body } = await buy(p, event, '0003');
  assert.equal(status, 202);
  assert.deepEqual(Object.keys(body).sort(), ['code', 'status', 'ticketId']);
  assert.equal(body.status, 'pending');
  assert.equal(await seats(event), 1);
  const { rows } = await api.pool.query(
    `SELECT t.channel, t.price_cents, s.state, o.status, o.event_type, o.payload, t.created_at = o.created_at AS same_transaction
     FROM tickets t JOIN purchase_sagas s ON s.ticket_id = t.id JOIN outbox_events o ON o.aggregate_id = s.id WHERE t.id = $1`,
    [body.ticketId],
  );
  assert.equal(rows.length, 1);
  const { payload, ...rest } = rows[0];
  assert.deepEqual(rest, {
    channel: 'web', price_cents: 10_000, state: 'requested', status: 'pending', event_type: 'PaymentRequested', same_transaction: true,
  });
  assert.deepEqual(Object.keys(payload).sort(), ['cardLast4', 'sagaId', 'ticketId']);
  assert.equal(payload.cardLast4, '0003');
});

test('falha em qualquer gravação desfaz a compra inteira', async () => {
  const event = await publishEvent(a, 1);
  const initial = await counts();
  await api.pool.query(`CREATE FUNCTION fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'falha forçada'; END $$`);
  for (const table of SALES_TABLES) {
    await api.pool.query(`CREATE TRIGGER forced AFTER INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION fail()`);
    const { status, body } = await buy(p, event);
    await api.pool.query(`DROP TRIGGER forced ON ${table}`);
    assert.deepEqual([status, body], [500, { error: 'internal_error' }], table);
    assert.deepEqual(await counts(), initial, table);
  }
  assert.equal((await buy(p, event)).status, 202);
});

test('sem vaga responde 409; recusado devolve a vaga e confirmado não (R05, R07, R08)', async () => {
  const event = await publishEvent(a, 1);
  const first = (await buy(p, event)).body.ticketId;
  const refused = await buy(p, event);
  assert.deepEqual([refused.status, refused.body], [409, { error: 'sold_out' }]);
  await setStatus(first, 'declined');
  const second = await buy(p, event);
  assert.equal(second.status, 202);
  await setStatus(second.body.ticketId, 'confirmed');
  assert.equal((await buy(p, event)).status, 409);
});

test('cartão inválido é recusado antes de tudo, sem criar nada (AC-F03-06)', async () => {
  const event = await publishEvent(a, 1);
  const initial = await counts();
  for (const body of [{ cardNumber: '123' }, { cardNumber: '40000000000000011' }, { cardNumber: '400000000000000x' }, { cardNumber: 4000000000000001 }, {}, [], undefined]) {
    for (const id of [event, 'evt_inexistente']) {
      const response = await p.call('POST', `/api/events/${id}/purchases`, body);
      assert.deepEqual([response.status, response.body], [422, { error: 'invalid_request' }], JSON.stringify(body));
    }
  }
  assert.deepEqual(await counts(), initial);
});

test('número do cartão não fica em nenhuma tabela (AC-F03-06)', async () => {
  const event = await publishEvent(a, 1);
  await p.call('POST', `/api/events/${event}/purchases`, { cardNumber: '5454123498767777' });
  const { rows } = await api.pool.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`);
  for (const { table_name: table } of rows) {
    const found = await api.pool.query(`SELECT 1 FROM ${table} x WHERE to_jsonb(x)::text LIKE '%545412349876%'`);
    assert.equal(found.rowCount, 0, table);
  }
});

test('rascunho, cancelado e inexistente recusam compra; publicado aceita (XF-03)', async () => {
  const draft = (await a.call('POST', '/api/organizer/events', {
    name: 'Rascunho', venue: 'Bar', startsAt: '2030-01-15T21:00:00-03:00', capacity: 5, priceCents: 100,
  })).body.id;
  const cancelled = await publishEvent(a, 5);
  await cancelFixture(api.pool, cancelled);
  for (const id of [draft, cancelled, 'evt_inexistente']) {
    const { status, body } = await buy(p, id);
    assert.deepEqual([status, body], [404, { error: 'event_not_available' }], id);
  }
  await a.call('POST', `/api/organizer/events/${draft}/publish`);
  assert.equal((await buy(p, draft)).status, 202);
});

test('cada ingresso guarda o preço vigente na sua compra (XF-03)', async () => {
  const event = await publishEvent(a, 5, 10_000, 'Preço');
  const first = (await buy(p, event)).body.ticketId;
  await editEvent(a, event, { priceCents: 15_000 });
  const second = (await buy(p, event)).body.ticketId;
  const prices = new Map((await p.call('GET', '/api/me/tickets')).body.map((t: any) => [t.ticketId, t.priceCents]));
  assert.deepEqual([prices.get(first), prices.get(second)], [10_000, 15_000]);
});

test('com compras reais, lotação não cai abaixo das ocupadas, e aumentar libera vagas (XF-04)', async () => {
  const event = await publishEvent(a, 2);
  await buy(p, event);
  await buy(p, event);
  const refused = await editEvent(a, event, { capacity: 1 });
  assert.deepEqual([refused.status, refused.body], [409, { error: 'capacity_below_occupied' }]);
  assert.equal((await buy(p, event)).status, 409);
  assert.equal((await editEvent(a, event, { capacity: 3 })).status, 200);
  assert.equal((await buy(p, event)).status, 202);
  assert.equal((await buy(p, event)).status, 409);
});

test('a compra pertence ao participante da sessão, e só ele a vê (XF-02, AC-F03-10)', async () => {
  const event = await publishEvent(a, 5, 2_500, 'Privado');
  const [ana, bia] = [await signup('ana'), await signup('bia')];
  for (const [session, status] of [[api.anonymous(), 401], [a, 403]] as const) {
    assert.equal((await buy(session, event)).status, status);
    assert.equal((await session.call('GET', '/api/me/tickets')).status, status);
  }
  const bought = await ana.session.call('POST', `/api/events/${event}/purchases`, {
    cardNumber: '4000000000000001', participantId: bia.id, buyerEmail: 'outra@example.com', channel: 'partner', priceCents: 1,
  });
  const { rows } = await api.pool.query('SELECT participant_id, buyer_email, channel, price_cents FROM tickets WHERE id = $1', [bought.body.ticketId]);
  assert.deepEqual(rows[0], { participant_id: ana.id, buyer_email: ana.email, channel: 'web', price_cents: 2_500 });
  assert.deepEqual((await ana.session.call('GET', '/api/me/tickets')).body, [{
    ticketId: bought.body.ticketId, code: bought.body.code, eventId: event, status: 'pending', checkedIn: false,
    eventName: 'Privado', startsAt: '2030-01-15T21:00:00-03:00', priceCents: 2_500,
  }]);
  assert.deepEqual((await bia.session.call('GET', '/api/me/tickets')).body, []);
});

test('mesma operação atende o canal parceiro: sem participante e na mesma lotação', async () => {
  const event = await publishEvent(a, 1);
  const command = { eventId: event, channel: 'partner', buyerEmail: ' Ana@Example.com ', cardNumber: '4000000000000001' } as const;
  const ticket = await purchaseTicket(api.pool, command);
  const { rows } = await api.pool.query('SELECT participant_id, buyer_email, channel FROM tickets WHERE id = $1', [ticket.ticketId]);
  assert.deepEqual(rows[0], { participant_id: null, buyer_email: 'ana@example.com', channel: 'partner' });
  assert.equal((await buy(p, event)).status, 409);
  await assert.rejects(purchaseTicket(api.pool, command), { statusCode: 409, code: 'sold_out' });
  await assert.rejects(purchaseTicket(api.pool, { ...command, buyerEmail: 'x' }), { statusCode: 422 });
  assert.deepEqual(await getTicketView(api.pool, ticket.ticketId), ticket);
  assert.deepEqual(await getTicketViewByCode(api.pool, ticket.code), ticket);
  assert.equal(await getTicketViewByCode(api.pool, 'ZZZZZZZZ'), null);
});

test('código repetido leva a novo sorteio, sem compra dupla nem erro ao cliente', async () => {
  const event = await publishEvent(a, 5);
  const command = { eventId: event, channel: 'partner', buyerEmail: 'a@example.com', cardNumber: '4000000000000001' } as const;
  const { code } = await purchaseTicket(api.pool, command);
  const draws = [code, code, 'ABCDEFGH'];
  assert.equal((await purchaseTicket(api.pool, command, () => draws.shift()!)).code, 'ABCDEFGH');
  assert.equal(await seats(event), 3);
  await assert.rejects(purchaseTicket(api.pool, command, () => code), { code: '23505' });
  assert.equal(await seats(event), 3);
});

test('nenhuma invariante de venda foi violada por estes cenários', async () => {
  // As mudanças diretas de status acima não passam pela Saga; alinhar antes de conferir.
  await api.pool.query(`UPDATE purchase_sagas s SET state = CASE t.status WHEN 'confirmed' THEN 'approved' ELSE 'declined' END, completed_at = now()
    FROM tickets t WHERE t.id = s.ticket_id AND t.status IN ('confirmed', 'declined')`);
  assert.deepEqual(await salesViolations(api.pool), []);
});
