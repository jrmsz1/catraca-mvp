// Encontro de F01 e F02 (XF-01): quem pode agir sobre qual evento.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startApi, type Session } from '../support/http.ts';

let api: Awaited<ReturnType<typeof startApi>>;
before(async () => { api = await startApi(); });
after(() => api.stop());

const BASE = '/api/organizer/events';
const secret = { name: 'Segredo de A', venue: 'Local Reservado', startsAt: '2030-01-15T21:00:00-03:00', capacity: 77, priceCents: 12_345 };
const operations = (id: string): Array<[string, string, object?]> => [
  ['GET', `${BASE}/${id}`], ['PATCH', `${BASE}/${id}`, { name: 'Invadido' }], ['POST', `${BASE}/${id}/publish`],
];
const row = async (id: string) => (await api.pool.query('SELECT * FROM events WHERE id = $1', [id])).rows[0];

async function assertDenied(session: Session, id: string, calls: Array<[string, string, object?]>, status: number, error: string) {
  const original = await row(id);
  for (const [method, path, body] of calls) {
    const response = await session.call(method, path, body);
    assert.deepEqual([response.status, response.body], [status, { error }], `${method} ${path}`);
  }
  assert.deepEqual(await row(id), original);
}

test('cada organizador só vê e opera os próprios eventos', async () => {
  const [a, b] = [await api.login('a'), await api.login('b')];
  const id = (await a.call('POST', BASE, secret)).body.id;
  await assertDenied(b, id, operations(id), 404, 'not_found');
  const missing = await b.call('GET', `${BASE}/evt_inexistente`);
  assert.equal((await b.call('GET', `${BASE}/${id}`)).text, missing.text);
  assert.deepEqual((await b.call('GET', BASE)).body, []);
  const ofB = (await b.call('POST', BASE, { ...secret, name: 'De B' })).body.id;
  assert.deepEqual((await a.call('GET', BASE)).body.map((e: { id: string }) => e.id), [id]);
  assert.deepEqual((await b.call('GET', BASE)).body.map((e: { id: string }) => e.id), [ofB]);
});

test('participante e visitante não acessam a área de organizador, nem com evento publicado', async () => {
  const a = await api.login('a');
  const id = (await a.call('POST', BASE, secret)).body.id;
  await a.call('POST', `${BASE}/${id}/publish`);
  const calls: Array<[string, string, object?]> = [...operations(id), ['GET', BASE], ['POST', BASE, secret]];
  const count = async () => (await api.pool.query('SELECT count(*)::int AS n FROM events')).rows[0].n;
  const initial = await count();
  await assertDenied(await api.login('participant'), id, calls, 403, 'forbidden');
  await assertDenied(api.anonymous(), id, calls, 401, 'unauthorized');
  assert.equal(await count(), initial);
});

test('depois de sair, o organizador não opera mais', async () => {
  const a = await api.login('a');
  const id = (await a.call('POST', BASE, secret)).body.id;
  const stolen = api.anonymous();
  stolen.cookie = a.cookie;
  await a.call('POST', '/api/auth/logout');
  await assertDenied(a, id, [...operations(id), ['POST', BASE, secret]], 401, 'unauthorized');
  await assertDenied(stolen, id, operations(id), 401, 'unauthorized');
});

test('participante recém-cadastrado pedindo papel de organizador continua sem acesso', async () => {
  const session = api.anonymous();
  await session.call('POST', '/api/auth/signup', { name: 'X', email: 'x@example.com', password: 'senha-forte-1', role: 'organizer' });
  assert.equal((await session.call('POST', BASE, secret)).status, 403);
});
