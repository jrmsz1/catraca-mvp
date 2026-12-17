import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { getDashboard } from '@catraca/api/dashboard/get-dashboard.ts';
import { newId } from '@catraca/api/infrastructure/ids.ts';
import type { Pool } from '@catraca/api/infrastructure/database/pool.ts';
import { SEED_PARTNER } from '@catraca/api/seed.ts';
import { dashboard, view } from '../support/dashboard.ts';
import { startApi, type Session } from '../support/http.ts';
import { dispatchPurchases, settleTicket } from '../support/payments.ts';
import { buy, cancelSales, editEvent, publishEvent, salesViolations } from '../support/sales.ts';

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

type Sold = { ticketId: string; code: string };
async function purchase(event: string, last4: string, channel: 'web' | 'partner' = 'web'): Promise<Sold> {
  const { status, body } = channel === 'web'
    ? await buy(p, event, last4)
    : await api.anonymous().call('POST', `/api/partner/events/${event}/purchases`,
      { buyerEmail: 'x@example.com', cardNumber: `400000000000${last4}` }, { 'x-api-key': SEED_PARTNER.apiKey });
  assert.equal(status, 202);
  return body;
}
async function paid(event: string, last4 = '0001', channel: 'web' | 'partner' = 'web'): Promise<Sold> {
  const sold = await purchase(event, last4, channel);
  await settleTicket(api.pool, sold.ticketId);
  return sold;
}
const enter = async (event: string, code: string): Promise<string> =>
  (await a.call('POST', `/api/organizer/events/${event}/checkins`, { code })).body.outcome;

test('evento sem ingresso, publicado ou rascunho, mostra zeros e a lotação inteira', async () => {
  assert.deepEqual(await dashboard(a, await publishEvent(a, 3)), view(0, 0, 0, 3, 0, 0));
  const { body: draft } = await a.call('POST', '/api/organizer/events', {
    name: 'Rascunho', venue: 'Bar', startsAt: '2030-01-15T21:00:00-03:00', capacity: 7, priceCents: 100,
  });
  assert.deepEqual(await dashboard(a, draft.id), view(0, 0, 0, 7, 0, 0));
});

test('números do passo 9 ao 10: receita usa o preço de cada compra, nos dois canais (AC-F06-01, AC-F06-02, XF-14, XF-16, XF-28)', async () => {
  const event = await publishEvent(a, 2, 10_000);
  const c1 = await paid(event);
  const t2 = await purchase(event, '0004', 'partner');
  assert.deepEqual(await dashboard(a, event), view(1, 1, 0, 0, 10_000, 0));
  await settleTicket(api.pool, t2.ticketId); // recusado
  assert.deepEqual(await dashboard(a, event), view(1, 0, 0, 1, 10_000, 0));
  await paid(event, '0001', 'partner');
  assert.deepEqual(await dashboard(a, event), view(2, 0, 0, 0, 20_000, 0));

  assert.notEqual((await editEvent(a, event, { capacity: 1 })).status, 200);
  assert.equal((await editEvent(a, event, { capacity: 3, priceCents: 15_000 })).status, 200);
  assert.deepEqual(await dashboard(a, event), view(2, 0, 0, 1, 20_000, 0));
  await paid(event, '0001', 'partner');
  assert.deepEqual(await dashboard(a, event), view(3, 0, 0, 0, 35_000, 0));

  assert.equal(await enter(event, c1.code), 'admitted');
  assert.deepEqual(await dashboard(a, event), view(3, 0, 1, 0, 35_000, 0));
  assert.equal(await enter(event, c1.code), 'already_used');
  assert.equal(await enter(event, t2.code), 'not_confirmed');
  assert.deepEqual(await dashboard(a, event), view(3, 0, 1, 0, 35_000, 0));
});

test('mudar preço não muda a receita obtida, e aumentar a lotação só muda as vagas (XF-13)', async () => {
  const event = await publishEvent(a, 4, 10_000);
  await paid(event);
  await editEvent(a, event, { priceCents: 1 });
  assert.deepEqual(await dashboard(a, event), view(1, 0, 0, 3, 10_000, 0));
  await editEvent(a, event, { capacity: 6 });
  assert.deepEqual(await dashboard(a, event), view(1, 0, 0, 5, 10_000, 0));
});

test('cancelar zera tudo menos estornados; utilizado estornado sai dos check-ins; aprovação tardia não conta (XF-15)', async () => {
  const event = await publishEvent(a, 5, 5_000);
  const used = await paid(event);
  await paid(event, '0001', 'partner');
  await paid(event, '0002');
  const late = await purchase(event, '0003');
  await dispatchPurchases(api.pool);
  await enter(event, used.code);
  assert.deepEqual(await dashboard(a, event), view(2, 1, 1, 2, 10_000, 0));

  assert.equal((await cancelSales(a, event)).status, 200);
  const cancelled = view(0, 0, 0, 0, 0, 2);
  assert.deepEqual(await dashboard(a, event), cancelled);
  assert.equal((await api.pool.query('SELECT 1 FROM tickets WHERE id = $1 AND checked_in_at IS NOT NULL', [used.ticketId])).rowCount, 1);

  await settleTicket(api.pool, late.ticketId);
  const { rows } = await api.pool.query('SELECT s.state, t.status FROM purchase_sagas s JOIN tickets t ON t.id = s.ticket_id WHERE t.id = $1', [late.ticketId]);
  assert.deepEqual(rows, [{ state: 'compensated', status: 'cancelled' }]);
  assert.deepEqual(await dashboard(a, event), cancelled);
});

test('somente o dono vê o painel; as recusas não trazem número algum (XF-12)', async () => {
  const event = await publishEvent(a, 5);
  await paid(event);
  const path = `/api/organizer/events/${event}/dashboard`;
  const former = await api.login('a');
  const { cookie } = former;
  await former.call('POST', '/api/auth/logout');
  former.cookie = cookie; // quem guardou o cookie depois de sair
  const cases: Array<[Session, string, number, string]> = [
    [b, path, 404, 'not_found'], [a, '/api/organizer/events/evt_inexistente/dashboard', 404, 'not_found'],
    [p, path, 403, 'forbidden'], [api.anonymous(), path, 401, 'unauthorized'], [former, path, 401, 'unauthorized'],
  ];
  for (const [session, url, status, error] of cases) {
    const response = await session.call('GET', url);
    assert.deepEqual([response.status, response.text], [status, JSON.stringify({ error })]);
  }
  assert.equal((await api.anonymous().call('GET', path, undefined, { 'x-api-key': SEED_PARTNER.apiKey })).status, 401);
});

// ---------- Volume ----------
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const STATUSES = ['confirmed', 'confirmed', 'confirmed', 'pending', 'declined'] as const;
const SAGA = { confirmed: 'approved', pending: 'requested', declined: 'declined' } as const;
let sequence = 0;
function nextCode(): string {
  const n = sequence++;
  return Array.from({ length: 8 }, (_, digit) => ALPHABET[Math.floor(n / 32 ** digit) % 32]).join('');
}

/** Insere ingressos em estados válidos, com Saga e Outbox, e devolve o painel calculado em JavaScript. */
async function fill(event: string, capacity: number, total: number, price: (i: number) => number) {
  const tickets = Array.from({ length: total }, (_, i) => ({
    id: newId('tkt'), saga: newId('sag'), outbox: newId('obx'), price: price(i), status: STATUSES[i % STATUSES.length]!,
    used: i % 7 === 0 && STATUSES[i % STATUSES.length] === 'confirmed',
    code: nextCode(),
  }));
  await api.pool.query(
    `WITH input AS (SELECT * FROM jsonb_to_recordset($2::jsonb)
         AS x(id text, saga text, outbox text, code text, price int, status text, used boolean, state text)),
       t AS (INSERT INTO tickets (id, event_id, code, channel, buyer_email, price_cents, status, checked_in_at)
         SELECT id, $1, code, 'partner', 'x@example.com', price, status, CASE WHEN used THEN now() END FROM input),
       s AS (INSERT INTO purchase_sagas (id, ticket_id, state, completed_at)
         SELECT saga, id, state, CASE WHEN state <> 'requested' THEN now() END FROM input)
     INSERT INTO outbox_events (id, aggregate_type, aggregate_id, event_type, payload, status, processed_at)
       SELECT outbox, 'purchase_saga', saga, 'PaymentRequested', jsonb_build_object('ticketId', id), 'processed', now() FROM input`,
    [event, JSON.stringify(tickets.map((t) => ({ ...t, state: SAGA[t.status] })))],
  );
  const of = (status: string) => tickets.filter((t) => t.status === status);
  return view(of('confirmed').length, of('pending').length, of('confirmed').filter((t) => t.used).length,
    capacity - of('confirmed').length - of('pending').length, of('confirmed').reduce((sum, t) => sum + t.price, 0), 0);
}

test('de um a 3.000 ingressos: números exatos, um único comando SQL e leitura pelo índice do evento', async () => {
  const organizer = (await a.call('GET', '/api/auth/me')).body.id;
  const MAX_INT = 2_147_483_647; // a soma não cabe em int4, e cabe com folga no inteiro seguro do JavaScript
  const cases = [[1, () => 999], [40, (i: number) => 1 + i], [400, (i: number) => 9_999 + (i % 7)], [3_000, (i: number) => MAX_INT - i]] as const;
  const events: string[] = [];
  const log: string[] = [];
  for (const [total, price] of cases) {
    const event = await publishEvent(a, 5_000);
    events.push(event);
    const expected = await fill(event, 5_000, total, price);
    const times: number[] = [];
    for (let i = 0; i < 20; i++) {
      const start = performance.now();
      assert.deepEqual(await dashboard(a, event), expected, `${total} ingressos`);
      times.push(performance.now() - start);
    }
    times.sort((x, y) => x - y);
    log.push(`${total}: mediana ${times[10]!.toFixed(1)} ms, máximo ${times[19]!.toFixed(1)} ms`);
  }

  const commands: string[] = [];
  const spy = { query: (text: string, values: unknown[]) => { commands.push(text); return api.pool.query(text, values); } } as unknown as Pool;
  await getDashboard(spy, organizer, events[3]!);
  assert.equal(commands.length, 1);

  await api.pool.query('ANALYZE tickets');
  const { rows } = await api.pool.query(`EXPLAIN (ANALYZE, BUFFERS) ${commands[0]}`, [events[1], organizer]);
  const plan = rows.map((r) => r['QUERY PLAN']).join('\n');
  assert.match(plan, /tickets_event_status_idx/);
  assert.doesNotMatch(plan, /Seq Scan on tickets/);

  // O maior evento, cancelado pela API: cada confirmado vira um estornado, e nada mais sobra.
  const { confirmed } = await dashboard(a, events[3]!);
  assert.equal((await cancelSales(a, events[3]!)).status, 200);
  assert.deepEqual(await dashboard(a, events[3]!), view(0, 0, 0, 0, 0, confirmed));
  console.log(`painel por HTTP, 20 leituras — ${log.join('; ')}; plano com 40 de ${sequence} ingressos: ${plan.match(/Execution Time: .*/)![0]}`);
});
