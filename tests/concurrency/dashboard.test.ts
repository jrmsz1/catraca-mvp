// O painel sob escrita simultânea: toda leitura mostra um único instante, e nenhuma leitura espera ou atrasa uma venda.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import type { DashboardView } from '@catraca/contracts';
import { getDashboard } from '@catraca/api/dashboard/get-dashboard.ts';
import { withTransaction } from '@catraca/api/infrastructure/database/transaction.ts';
import { lockEvent } from '@catraca/api/tickets/occupancy.ts';
import { dashboard, view } from '../support/dashboard.ts';
import { startApi, type Session } from '../support/http.ts';
import { dispatchPurchases, settleTicket } from '../support/payments.ts';
import { buy, cancelSales, editEvent, publishEvent, salesViolations } from '../support/sales.ts';

let api: Awaited<ReturnType<typeof startApi>>;
let a: Session;
let p: Session;
let organizer: string;
before(async () => {
  api = await startApi();
  a = await api.login('a');
  p = await api.login('participant');
  organizer = (await a.call('GET', '/api/auth/me')).body.id;
});
after(async () => {
  const violations = await salesViolations(api.pool);
  const { rows } = await api.pool.query('SELECT deadlocks::int AS n FROM pg_stat_database WHERE datname = current_database()');
  await api.stop();
  assert.deepEqual(violations, []);
  assert.equal(rows[0].n, 0, 'deadlocks');
});

type Sold = { ticketId: string; code: string };
async function pending(event: string, last4 = '0001'): Promise<Sold> {
  const { status, body } = await buy(p, event, last4);
  assert.equal(status, 202);
  return body;
}
async function paid(event: string): Promise<Sold> {
  const sold = await pending(event);
  await settleTicket(api.pool, sold.ticketId);
  return sold;
}
const enter = (event: string, code: string) => a.call('POST', `/api/organizer/events/${event}/checkins`, { code });

/** Falha em vez de travar: se a leitura esperasse o lock que o próprio teste segura, nunca terminaria. */
async function promptDashboard(event: string): Promise<DashboardView> {
  const timer = new AbortController();
  const late = setTimeout(2_000, undefined, { signal: timer.signal }).then(() => { throw new Error('o painel esperou um lock'); });
  late.catch(() => {});
  try {
    return await Promise.race([dashboard(a, event), late]);
  } finally {
    timer.abort();
  }
}

async function waitBlocked(): Promise<void> {
  for (let attempt = 0; attempt < 400; attempt++) {
    const { rows } = await api.pool.query(
      `SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`);
    if (rows[0].n === 1) return;
    await setTimeout(5);
  }
  throw new Error('a operação não chegou à barreira');
}

test('cancelamento parado no meio, com evento e ingressos já alterados: o painel mostra tudo de antes, depois tudo de depois', async () => {
  const event = await publishEvent(a, 5, 5_000);
  const used = await paid(event);
  await paid(event);
  const waiting = await pending(event);
  await enter(event, used.code);
  const old = view(2, 1, 1, 2, 10_000, 0);
  assert.deepEqual(await dashboard(a, event), old);

  // A última escrita do cancelamento é nas Sagas: segurar uma delas o detém depois de mudar evento e ingressos.
  let cancelling: ReturnType<typeof cancelSales>;
  await withTransaction(api.pool, async (holder) => {
    await holder.query('SELECT 1 FROM purchase_sagas WHERE ticket_id = $1 FOR UPDATE', [waiting.ticketId]);
    cancelling = cancelSales(a, event);
    await waitBlocked();
    for (let i = 0; i < 20; i++) assert.deepEqual(await promptDashboard(event), old);
  });
  assert.equal((await cancelling!).status, 200);
  assert.deepEqual(await dashboard(a, event), view(0, 0, 0, 0, 0, 2));
});

test('escrita retida no lock do evento não retém o painel, e leitura aberta não retém escrita', async () => {
  const event = await publishEvent(a, 5);
  const { ticketId, code } = await pending(event);
  await withTransaction(api.pool, async (holder) => {
    await lockEvent(holder, event);
    assert.deepEqual(await promptDashboard(event), view(0, 1, 0, 4, 0, 0));
  });
  // Uma transação que já leu o painel e continua aberta não segura compra, pagamento, edição, check-in nem cancelamento.
  await withTransaction(api.pool, async (reader) => {
    await reader.query(`SET LOCAL lock_timeout = '1s'`);
    const seen = [await getDashboard(reader, organizer, event)];
    const step = async () => seen.push(await getDashboard(reader, organizer, event));
    await settleTicket(api.pool, ticketId); await step();
    await pending(event); await step();
    assert.equal((await editEvent(a, event, { priceCents: 77, capacity: 9 })).status, 200); await step();
    assert.equal((await enter(event, code)).body.outcome, 'admitted'); await step();
    assert.equal((await cancelSales(a, event)).status, 200); await step();
    assert.deepEqual(seen, [view(0, 1, 0, 4, 0, 0), view(1, 0, 0, 4, 10_000, 0), view(1, 1, 0, 3, 10_000, 0),
      view(1, 1, 0, 7, 10_000, 0), view(1, 1, 1, 7, 10_000, 0), view(0, 0, 0, 0, 0, 1)]);
  });
});

test('resposta que chega depois do cancelamento não muda o painel, aprovada ou recusada', async () => {
  const event = await publishEvent(a, 5);
  await paid(event);
  const late = [await pending(event, '0001'), await pending(event, '0002')];
  await dispatchPurchases(api.pool);
  await cancelSales(a, event);
  const cancelled = view(0, 0, 0, 0, 0, 1);
  const [seen] = await Promise.all([
    Promise.all(Array.from({ length: 20 }, () => dashboard(a, event))),
    ...late.map(({ ticketId }) => settleTicket(api.pool, ticketId)),
  ]);
  for (const reading of [...seen, await dashboard(a, event)]) assert.deepEqual(reading, cancelled);
});

// Preços escolhidos para que a receita revele quantos ingressos de cada preço foram somados.
const [OLD_PRICE, NEW_PRICE] = [10_000, 10_001];
function assertPossible(v: DashboardView, capacities: number[]): void {
  const label = JSON.stringify(v);
  assert.ok(Object.values(v).every((n) => Number.isInteger(n) && n >= 0), label);
  if (v.refunded > 0) return assert.deepEqual(v, view(0, 0, 0, 0, 0, v.refunded)); // cancelado, por inteiro
  assert.ok(capacities.includes(v.confirmed + v.pending + v.availableSeats), label);
  assert.ok(v.checkedIn <= v.confirmed, label);
  const withNewPrice = v.revenueCents - v.confirmed * OLD_PRICE;
  assert.ok(withNewPrice >= 0 && withNewPrice <= v.confirmed * (NEW_PRICE - OLD_PRICE), label);
}

test('compra, pagamento, recusa, edição, check-in e cancelamento ao mesmo tempo: toda leitura é um instante possível (5 rodadas)', async () => {
  const distinct = new Set<string>();
  let readings = 0;
  for (let round = 0; round < 5; round++) {
    const capacities = [20, 24];
    const event = await publishEvent(a, capacities[0]!, OLD_PRICE);
    const first = await paid(event);
    let writing = true;
    const readers = Array.from({ length: 4 }, async () => {
      while (writing) {
        const reading = await dashboard(a, event);
        assertPossible(reading, capacities);
        distinct.add(JSON.stringify(reading));
        readings++;
      }
    });
    const seller = async (last4: string) => {
      const { status, body } = await buy(p, event, last4);
      if (status !== 202) return;
      await settleTicket(api.pool, body.ticketId);
      if (last4 === '0001') await enter(event, body.code);
    };
    try {
      await Promise.all([
        ...Array.from({ length: 30 }, (_, i) => seller(i % 3 ? '0001' : '0002')),
        editEvent(a, event, { priceCents: NEW_PRICE }), editEvent(a, event, { capacity: capacities[1] }),
        ...Array.from({ length: 5 }, () => enter(event, first.code)),
      ]);
      const settled = await dashboard(a, event);
      const { rows } = await api.pool.query('SELECT status, price_cents, checked_in_at FROM tickets WHERE event_id = $1', [event]);
      const confirmed = rows.filter((r) => r.status === 'confirmed');
      const waiting = rows.filter((r) => r.status === 'pending').length;
      assert.deepEqual(settled, view(confirmed.length, waiting, confirmed.filter((r) => r.checked_in_at).length,
        24 - confirmed.length - waiting, confirmed.reduce((sum, r) => sum + r.price_cents, 0), 0));
      await Promise.all([cancelSales(a, event), ...Array.from({ length: 5 }, () => seller('0001'))]);
      assert.deepEqual(await dashboard(a, event), view(0, 0, 0, 0, 0, (await api.pool.query(
        `SELECT 1 FROM tickets WHERE event_id = $1 AND status = 'refunded'`, [event])).rowCount!));
    } finally {
      writing = false;
      await Promise.all(readers);
    }
  }
  console.log(`${readings} leituras, ${distinct.size} painéis diferentes observados`);
  assert.ok(distinct.size > 25, 'as leituras não se intercalaram com as escritas');
});
