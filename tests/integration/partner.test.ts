// API de parceiros (F07) por HTTP real. O que depende do nginx está em partner-public.test.ts.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { SEED_PARTNER } from '@catraca/api/seed.ts';
import { startApi, type Session } from '../support/http.ts';
import { buy, cancelSales, editEvent, publishEvent } from '../support/sales.ts';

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

test('sem chave ou com chave inválida, a listagem responde 401 (AC-F07-05)', async () => {
  const { rows } = await api.pool.query('SELECT key_hash FROM partner_api_keys');
  for (const headers of [...BAD_KEYS, { 'x-api-key': rows[0].key_hash }]) {
    assert.deepEqual(await partner('GET', '/events', undefined, headers), [401, { error: 'unauthorized' }]);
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

test('compra da vitrine aparece na listagem, e evento esgotado continua listado com zero (XF-18)', async () => {
  const event = await publishEvent(a, 1);
  assert.equal((await buy(p, event)).status, 202);
  assert.equal((await listed(event)).availableSeats, 0);
});
