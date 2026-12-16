// R07 na rota fixa do parceiro: a rajada do passo 15 do Fluxo do avaliador, em 10 eventos novos.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { SEED_PARTNER } from '@catraca/api/seed.ts';
import { BURST, CARDS } from '../fixtures/scenarios.ts';
import { startApi, type Session } from '../support/http.ts';
import { publishEvent, salesViolations } from '../support/sales.ts';

let api: Awaited<ReturnType<typeof startApi>>;
let a: Session;
before(async () => { api = await startApi(); a = await api.login('a'); });
after(() => api.stop());

const KEY = { 'x-api-key': SEED_PARTNER.apiKey };

test('30 compras simultâneas de parceiro em 5 vagas: exatamente 5 aceitas e 25 esgotadas (10 rodadas)', async () => {
  for (let round = 1; round <= 10; round++) {
    const event = await publishEvent(a, BURST.accepted);
    const responses = await Promise.all(Array.from({ length: BURST.requests }, (_, i) =>
      api.anonymous().call('POST', `/api/partner/events/${event}/purchases`, { buyerEmail: `carga${i}@example.com`, cardNumber: CARDS.approvedFast }, KEY)));
    const accepted = responses.filter(({ status }) => status === 202);
    const refused = responses.filter(({ status, body }) => status === 409 && body.error === 'sold_out');
    assert.deepEqual([accepted.length, refused.length], [BURST.accepted, BURST.soldOut], `rodada ${round}`);

    const { rows } = await api.pool.query('SELECT id FROM tickets WHERE event_id = $1 ORDER BY id', [event]);
    assert.deepEqual(rows.map(({ id }) => id), accepted.map(({ body }) => body.ticketId).sort(), `rodada ${round}`);
    const listed = (await api.anonymous().call('GET', '/api/partner/events', undefined, KEY)).body;
    assert.equal(listed.find(({ id }: { id: string }) => id === event).availableSeats, 0);
  }
  assert.deepEqual(await salesViolations(api.pool), []);
});
