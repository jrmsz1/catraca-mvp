// R07 por HTTP real, com a rota de compra do participante. A rajada na rota fixa do parceiro é de F07 (F07-C09).
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { BURST } from '../fixtures/scenarios.ts';
import { startApi, type Session } from '../support/http.ts';
import { buy, cancelFixture, editEvent, publishEvent, salesViolations } from '../support/sales.ts';

let api: Awaited<ReturnType<typeof startApi>>;
let a: Session;
let p: Session;
before(async () => { api = await startApi(); a = await api.login('a'); p = await api.login('participant'); });
after(() => api.stop());

const tally = (statuses: number[]) => Object.fromEntries(Object.entries(Object.groupBy(statuses, String)).map(([k, v]) => [k, v!.length]));
const burst = async (event: string, size: number, spread = 0) =>
  tally(await Promise.all(Array.from({ length: size }, async (_, i) => { await setTimeout(i * spread); return (await buy(p, event)).status; })));
const active = async (event: string): Promise<number> =>
  (await api.pool.query(`SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`, [event])).rows[0].n;

test('30 compras simultâneas em 5 vagas: exatamente 5 aceitas e 25 recusadas (12 rodadas)', async () => {
  const durations: number[] = [];
  for (let round = 1; round <= 12; round++) {
    const event = await publishEvent(a, BURST.accepted);
    const start = performance.now();
    assert.deepEqual(await burst(event, BURST.requests), { 202: BURST.accepted, 409: BURST.soldOut }, `rodada ${round}`);
    durations.push(Math.round(performance.now() - start));
    assert.equal(await active(event), BURST.accepted);
  }
  console.log('duração de cada rajada (ms):', durations.join(' '));
  assert.deepEqual(await salesViolations(api.pool), []);
});

test('300 compras simultâneas em 40 vagas, sem erro 500 por disputa', async () => {
  const event = await publishEvent(a, 40);
  assert.deepEqual(await burst(event, 300), { 202: 40, 409: 260 });
});

test('rajadas em eventos diferentes não interferem entre si', async () => {
  const events = await Promise.all(Array.from({ length: 6 }, () => publishEvent(a, 5)));
  for (const result of await Promise.all(events.map((event) => burst(event, 30)))) assert.deepEqual(result, { 202: 5, 409: 25 });
});

test('compra disputando com mudança de lotação termina sempre coerente (20 rodadas)', async () => {
  const outcomes: Record<number, number> = {};
  for (let round = 0; round < 20; round++) {
    const event = await publishEvent(a, 10);
    const [sales, edit] = await Promise.all([burst(event, 15, round % 4), setTimeout(round % 5).then(() => editEvent(a, event, { capacity: 4 }))]);
    outcomes[edit.status] = (outcomes[edit.status] ?? 0) + 1;
    const capacity = edit.status === 200 ? 4 : 10;
    assert.ok([200, 409].includes(edit.status));
    assert.deepEqual(sales, { 202: capacity, 409: 15 - capacity });
    assert.equal(await active(event), capacity);
  }
  console.log('desfechos da edição:', outcomes);
});

test('compra disputando com cancelamento não deixa ingresso ativo (20 rodadas, cancelamento por fixture)', async () => {
  let before = 0;
  let afterwards = 0;
  for (let round = 0; round < 20; round++) {
    const event = await publishEvent(a, 30);
    const [sales] = await Promise.all([burst(event, 30, 1), setTimeout(5 + round).then(() => cancelFixture(api.pool, event))]);
    assert.deepEqual(Object.keys(sales).filter((s) => !['202', '404'].includes(s)), []);
    before += sales[202] ?? 0;
    afterwards += sales[404] ?? 0;
    assert.equal(await active(event), 0);
  }
  console.log('compras antes e depois do cancelamento:', before, afterwards);
  assert.deepEqual(await salesViolations(api.pool), []);
});
