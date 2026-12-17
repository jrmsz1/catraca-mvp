// Os números dos passos 4 a 10 e 12 a 14 do Fluxo do avaliador, pelo endereço público, com worker e gateway no modo padrão.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { requireEnv } from '@catraca/api/config.ts';
import { SEED_PARTNER } from '@catraca/api/seed.ts';
import { EVALUATOR_EVENTS } from '../fixtures/scenarios.ts';
import { dashboard, view } from '../support/dashboard.ts';
import { Session } from '../support/http.ts';
import { liveLogin, livePool, waitOutcome } from '../support/live.ts';
import { buy, cancelSales, editEvent, publishEvent } from '../support/sales.ts';

const partner = (method: string, path: string, body?: unknown) =>
  new Session(requireEnv('WEB_URL')).call(method, `/api/partner${path}`, body, { 'x-api-key': SEED_PARTNER.apiKey });
const sell = async (event: string, last4: string): Promise<{ ticketId: string; code: string }> => {
  const { status, body } = await partner('POST', `/events/${event}/purchases`, { buyerEmail: 't@example.com', cardNumber: `400000000000${last4}` });
  assert.equal(status, 202);
  return body;
};
const ticketStatus = async (id: string): Promise<string> => (await partner('GET', `/tickets/${id}`)).body.status;
async function waitStatus(id: string, expected: string, limitSeconds: number): Promise<void> {
  const since = Date.now();
  for (let status = 'pending'; status === 'pending'; await setTimeout(100)) {
    assert.ok(Date.now() - since < limitSeconds * 1000, `${id} ainda pendente após ${limitSeconds} s`);
    if ((status = await ticketStatus(id)) !== 'pending') return assert.equal(status, expected);
  }
}

describe('painel no modo padrão', { concurrency: true }, () => {
  test('E1: receita de R$ 350,00 com dois preços e dois canais, e um check-in contado uma vez', async () => {
    const pool = livePool();
    const [a, p] = [await liveLogin(0), await liveLogin(2)];
    const { name, capacity, priceCents } = EVALUATOR_EVENTS.E1;
    const event = await publishEvent(a, capacity, priceCents, name);
    const t1 = (await buy(p, event, '0001')).body;
    assert.equal((await waitOutcome(p, t1.ticketId, Date.now(), 5)).status, 'confirmed');
    const t2 = await sell(event, '0004');
    assert.deepEqual(await dashboard(a, event), view(1, 1, 0, 0, 10_000, 0));
    await waitStatus(t2.ticketId, 'declined', 45);
    assert.deepEqual(await dashboard(a, event), view(1, 0, 0, 1, 10_000, 0));

    const t3 = await sell(event, '0001');
    await waitStatus(t3.ticketId, 'confirmed', 5);
    assert.deepEqual(await dashboard(a, event), view(2, 0, 0, 0, 20_000, 0));
    assert.notEqual((await editEvent(a, event, { capacity: 1 })).status, 200);
    assert.equal((await editEvent(a, event, { capacity: 3, priceCents: 15_000 })).status, 200);
    const t4 = await sell(event, '0001');
    await waitStatus(t4.ticketId, 'confirmed', 5);
    assert.deepEqual(await dashboard(a, event), view(3, 0, 0, 0, 35_000, 0));
    const { rows } = await pool.query('SELECT id, price_cents FROM tickets WHERE id = ANY($1)', [[t1.ticketId, t3.ticketId, t4.ticketId]]);
    assert.deepEqual(Object.fromEntries(rows.map((r) => [r.id, r.price_cents])),
      { [t1.ticketId]: 10_000, [t3.ticketId]: 10_000, [t4.ticketId]: 15_000 });

    for (const [code, message] of [[t1.code, 'Entrada liberada'], [t1.code, 'Ingresso já utilizado'], [t2.code, 'Ingresso não confirmado']]) {
      assert.equal((await a.call('POST', `/api/organizer/events/${event}/checkins`, { code })).body.message, message);
      assert.deepEqual(await dashboard(a, event), view(3, 0, 1, 0, 35_000, 0));
    }
    await pool.end();
  });

  test('E3: cancelado durante um pagamento lento, tudo é zero menos um estornado, antes e depois da resposta tardia', async () => {
    const pool = livePool();
    const a = await liveLogin(0);
    const { name, capacity, priceCents } = EVALUATOR_EVENTS.E3;
    const event = await publishEvent(a, capacity, priceCents, name);
    const started = Date.now();
    const t5 = await sell(event, '0003');
    const t6 = await sell(event, '0001');
    await waitStatus(t6.ticketId, 'confirmed', 5);
    assert.deepEqual(await dashboard(a, event), view(1, 1, 0, 3, 5_000, 0));

    assert.equal((await cancelSales(a, event)).status, 200);
    const cancelled = view(0, 0, 0, 0, 0, 1);
    assert.deepEqual(await dashboard(a, event), cancelled);
    assert.ok(!(await partner('GET', '/events')).body.some((e: { id: string }) => e.id === event));
    assert.ok(!(await a.call('GET', '/api/events')).body.some((e: { id: string }) => e.id === event));

    await setTimeout(46_000 - (Date.now() - started));
    assert.deepEqual([await ticketStatus(t5.ticketId), await ticketStatus(t6.ticketId)], ['cancelled', 'refunded']);
    const { rows } = await pool.query('SELECT state FROM purchase_sagas WHERE ticket_id = $1', [t5.ticketId]);
    assert.deepEqual(rows, [{ state: 'compensated' }]);
    assert.deepEqual(await dashboard(a, event), cancelled);
    await pool.end();
  });
});
