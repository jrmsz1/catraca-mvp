// Edição de lotação (F02) disputando com reservas que seguem o protocolo do ADR-003.
// As reservas são fixtures de banco: a compra HTTP será provada por F03.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { withTransaction } from '@catraca/api/infrastructure/database/transaction.ts';
import { availableSeats, countOccupiedSeats, lockEvent } from '@catraca/api/tickets/occupancy.ts';
import { insertTicket } from '../support/db.ts';
import { startApi, type Session } from '../support/http.ts';

let api: Awaited<ReturnType<typeof startApi>>;
before(async () => { api = await startApi(); });
after(() => api.stop());

async function publishedEvent(a: Session, capacity: number): Promise<string> {
  const { body } = await a.call('POST', '/api/organizer/events', {
    name: 'Show', venue: 'Bar', startsAt: '2030-01-15T21:00:00-03:00', capacity, priceCents: 1_000,
  });
  await a.call('POST', `/api/organizer/events/${body.id}/publish`);
  return body.id;
}
const resize = (a: Session, id: string, capacity: number) => a.call('PATCH', `/api/organizer/events/${id}`, { capacity });

test('reduzir a lotação durante reservas nunca deixa ocupadas acima da lotação (30 rodadas)', async () => {
  const a = await api.login('a');
  const outcomes: Record<number, number> = {};
  for (let round = 0; round < 30; round++) {
    const id = await publishedEvent(a, 10);
    const reserve = async (_: unknown, index: number) => {
      await setTimeout(index * (round % 3)); // rodadas com reservas juntas e escalonadas
      await withTransaction(api.pool, async (client) => {
        const event = (await lockEvent(client, id))!;
        if (availableSeats(event, await countOccupiedSeats(client, id)) > 0) await insertTicket(client, id);
      });
    };
    const [edit] = await Promise.all([resize(a, id, 3), ...Array.from({ length: 12 }, reserve)]);
    assert.ok([200, 409].includes(edit.status));
    outcomes[edit.status] = (outcomes[edit.status] ?? 0) + 1;
    assert.equal(await countOccupiedSeats(api.pool, id), edit.status === 200 ? 3 : 10, `rodada ${round}`);
  }
  console.log('desfechos da edição observados:', outcomes);
});

test('organizador alheio recebe 404 sem esperar o lock do evento', async () => {
  const [a, b] = [await api.login('a'), await api.login('b')];
  const id = await publishedEvent(a, 2);
  await withTransaction(api.pool, async (client) => {
    await lockEvent(client, id);
    const denied = await Promise.race([resize(b, id, 1), setTimeout(2_000, null)]);
    assert.equal(denied?.status, 404);
  });
});

test('edição espera a reserva em andamento e então a enxerga', async () => {
  const a = await api.login('a');
  const id = await publishedEvent(a, 2);
  let edit!: ReturnType<typeof resize>;
  await withTransaction(api.pool, async (client) => {
    await lockEvent(client, id);
    await insertTicket(client, id);
    await insertTicket(client, id);
    edit = resize(a, id, 1);
    assert.equal(await Promise.race([edit, setTimeout(200, 'esperando')]), 'esperando');
  });
  const { status, body } = await edit;
  assert.deepEqual([status, body], [409, { error: 'capacity_below_occupied' }]);
});
