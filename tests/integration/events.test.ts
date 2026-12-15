import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { withTransaction } from '@catraca/api/infrastructure/database/transaction.ts';
import { insertTicket } from '../support/db.ts';
import { startApi, type Session } from '../support/http.ts';

let api: Awaited<ReturnType<typeof startApi>>;
let a: Session;
before(async () => { api = await startApi(); a = await api.login('a'); });
after(() => api.stop());

const BASE = '/api/organizer/events';
const valid = { name: 'Jazz no Porão', venue: 'Bar', startsAt: '2030-01-15T21:00:00-03:00', capacity: 5, priceCents: 10_000 };
const yesterday = () => new Date(Date.now() - 86_400_000).toISOString();
const invalid = { error: 'invalid_request' };

async function create(extra: object = {}, publish = false): Promise<string> {
  const { status, body } = await a.call('POST', BASE, { ...valid, ...extra });
  assert.equal(status, 201);
  if (publish) assert.equal((await a.call('POST', `${BASE}/${body.id}/publish`)).status, 200);
  return body.id;
}
const sell = async (eventId: string, count: number) => {
  for (let i = 0; i < count; i++) await withTransaction(api.pool, (client) => insertTicket(client, eventId));
};
const cancelFixture = (id: string) =>
  api.pool.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [id]);
const onSale = async (id: string) =>
  (await api.anonymous().call('GET', '/api/events')).body.find((event: { id: string }) => event.id === id);

test('evento válido nasce rascunho, com os dados enviados (AC-F02-01)', async () => {
  const { status, body } = await a.call('POST', BASE, { ...valid, name: `  ${valid.name} `, status: 'published', organizerId: 'usr_x' });
  assert.equal(status, 201);
  const { id, ...rest } = body;
  assert.match(id, /^evt_/);
  assert.deepEqual(rest, { ...valid, status: 'draft', availableSeats: 5 });
  assert.deepEqual((await a.call('GET', `${BASE}/${id}`)).body, body);
});

test('início é devolvido no horário de São Paulo, qualquer que seja o offset recebido', async () => {
  const id = await create({ startsAt: '2030-01-16T00:00:00Z' });
  assert.equal((await a.call('GET', `${BASE}/${id}`)).body.startsAt, '2030-01-15T21:00:00-03:00');
});

test('dados inválidos são recusados ao criar e ao editar, sem efeito (AC-F02-02)', async () => {
  const id = await create();
  const before = (await a.call('GET', BASE)).body;
  const changes: object[] = [
    { name: ' ' }, { name: 5 }, { name: null }, { venue: '' }, { venue: 'x\u0000' },
    { capacity: 0 }, { capacity: -1 }, { capacity: 1.5 }, { capacity: '5' }, { capacity: 3_000_000_000 },
    { priceCents: 0 }, { priceCents: -100 }, { priceCents: 99.9 }, { priceCents: '100' }, { priceCents: 3_000_000_000 },
    { startsAt: yesterday() }, { startsAt: 'amanhã' }, { startsAt: '2030-01-15' }, { startsAt: '2030-01-15T21:00:00' },
    { startsAt: '2030-02-31T21:00:00-03:00' }, { startsAt: '2030-13-01T21:00:00-03:00' }, { startsAt: 1_900_000_000_000 },
  ];
  for (const change of changes) {
    for (const response of [await a.call('POST', BASE, { ...valid, ...change }), await a.call('PATCH', `${BASE}/${id}`, change)]) {
      assert.deepEqual([response.status, response.body], [422, invalid], JSON.stringify(change));
    }
  }
  for (const field of Object.keys(valid)) {
    assert.equal((await a.call('POST', BASE, { ...valid, [field]: undefined })).status, 422, field);
  }
  assert.deepEqual((await a.call('GET', BASE)).body, before);
});

test('evento com início já passado só é editado com nova data futura (R01)', async () => {
  const id = await create();
  await api.pool.query(`UPDATE events SET starts_at = now() - interval '1 hour' WHERE id = $1`, [id]);
  assert.equal((await a.call('PATCH', `${BASE}/${id}`, { name: 'Novo' })).status, 422);
  const moved = await a.call('PATCH', `${BASE}/${id}`, { name: 'Novo', startsAt: valid.startsAt });
  assert.deepEqual([moved.status, moved.body.name, moved.body.startsAt], [200, 'Novo', valid.startsAt]);
});

test('rascunho não é público; publicar o expõe, e repetir não tem efeito (AC-F02-03)', async () => {
  const id = await create();
  assert.equal(await onSale(id), undefined);
  assert.equal((await api.anonymous().call('GET', `/api/events/${id}`)).status, 404);
  const published = await a.call('POST', `${BASE}/${id}/publish`);
  assert.deepEqual([published.status, published.body.status], [200, 'published']);
  assert.deepEqual(await onSale(id), published.body);
  assert.deepEqual((await api.anonymous().call('GET', `/api/events/${id}`)).body, published.body);
  const at = async () => (await api.pool.query('SELECT published_at FROM events WHERE id = $1', [id])).rows[0].published_at.getTime();
  const first = await at();
  assert.equal((await a.call('POST', `${BASE}/${id}/publish`)).status, 200);
  assert.equal(await at(), first);
});

test('lotação não fica abaixo das vagas ocupadas, mas pode igualar ou aumentar (AC-F02-04)', async () => {
  const id = await create({}, true);
  await sell(id, 3);
  const resize = (capacity: number) => a.call('PATCH', `${BASE}/${id}`, { capacity });
  const refused = await resize(2);
  assert.deepEqual([refused.status, refused.body], [409, { error: 'capacity_below_occupied' }]);
  assert.equal((await onSale(id)).capacity, 5);
  assert.equal((await resize(3)).body.availableSeats, 0);
  assert.equal((await resize(6)).body.availableSeats, 3);
});

test('recusado não ocupa vaga; confirmado ocupa', async () => {
  const id = await create({}, true);
  await sell(id, 3);
  await api.pool.query(
    `UPDATE tickets SET status = CASE WHEN id = (SELECT min(id) FROM tickets WHERE event_id = $1) THEN 'declined' ELSE 'confirmed' END
     WHERE event_id = $1`, [id]);
  assert.equal((await onSale(id)).availableSeats, 3);
  assert.equal((await a.call('PATCH', `${BASE}/${id}`, { capacity: 1 })).status, 409);
  assert.equal((await a.call('PATCH', `${BASE}/${id}`, { capacity: 2 })).status, 200);
});

test('preço novo é persistido sem tocar ingressos existentes nem outros campos (AC-F02-05)', async () => {
  const id = await create({}, true);
  await sell(id, 1);
  const { status, body } = await a.call('PATCH', `${BASE}/${id}`, { priceCents: 15_000 });
  assert.equal(status, 200);
  assert.deepEqual(body, { ...valid, id, status: 'published', priceCents: 15_000, availableSeats: 4 });
  const { rows } = await api.pool.query('SELECT price_cents FROM tickets WHERE event_id = $1', [id]);
  assert.deepEqual(rows, [{ price_cents: 10_000 }]);
});

test('evento cancelado some do público e não é editado nem republicado (estado de fixture; F04 fará o cancelamento)', async () => {
  const id = await create({}, true);
  await cancelFixture(id);
  assert.equal(await onSale(id), undefined);
  assert.equal((await api.anonymous().call('GET', `/api/events/${id}`)).status, 404);
  const attempts = [await a.call('PATCH', `${BASE}/${id}`, { name: 'x' }), await a.call('PATCH', `${BASE}/${id}`, {}), await a.call('POST', `${BASE}/${id}/publish`)];
  for (const { status, body } of attempts) assert.deepEqual([status, body], [409, { error: 'event_cancelled' }]);
  const own = await a.call('GET', `${BASE}/${id}`);
  assert.deepEqual([own.status, own.body.status, own.body.availableSeats, own.body.name], [200, 'cancelled', 0, valid.name]);
});
