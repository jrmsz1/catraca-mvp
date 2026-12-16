// Precedência da API de parceiros nas recusas que aconteceriam antes dos hooks, pelo endereço público (nginx)
// e direto na API, com o worker real do ambiente.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { requireEnv } from '@catraca/api/config.ts';
import { SEED_PARTNER } from '@catraca/api/seed.ts';
import { CARDS } from '../fixtures/scenarios.ts';
import { Session } from '../support/http.ts';
import { liveLogin } from '../support/live.ts';
import { cancelSales, publishEvent } from '../support/sales.ts';

const WEB = requireEnv('WEB_URL');
const KEY = { 'x-api-key': SEED_PARTNER.apiKey };
const LONG = 'a'.repeat(200);
const ORDER = { buyerEmail: 'ana@example.com', cardNumber: CARDS.approvedFast };
const HUGE = { ...ORDER, padding: 'x'.repeat(1_100_000) };

const UNAUTHORIZED = [401, { error: 'unauthorized' }];
const INVALID = [422, { error: 'invalid_request' }];
const NOT_AVAILABLE = [404, { error: 'event_not_available' }];
const NO_TICKET = [404, { error: 'ticket_not_found' }];

const call = async (base: string, method: string, path: string, body?: unknown, headers: Record<string, string> = KEY) => {
  const response = await new Session(base).call(method, path, body, headers);
  return [response.status, response.body] as const;
};
const purchase = (event: string) => `/api/partner/events/${event}/purchases`;
const ticket = (id: string) => `/api/partner/tickets/${id}`;

let a: Session;
let onSale: string;
let soldOut: string;
let cancelled: string;
before(async () => {
  a = await liveLogin(0);
  onSale = await publishEvent(a, 5);
  soldOut = await publishEvent(a, 1);
  cancelled = await publishEvent(a, 1);
  // Aprovação lenta: a vaga fica ocupada durante e depois do teste.
  for (const event of [soldOut, cancelled]) {
    assert.equal((await call(WEB, 'POST', purchase(event), { ...ORDER, cardNumber: CARDS.approvedSlow }))[0], 202);
  }
  await cancelSales(a, cancelled);
});

for (const [name, base] of [['endereço público', WEB], ['API direta', requireEnv('API_URL')]] as const) {
  test(`${name}: id que o roteador recusaria e corpo acima de 1 MB seguem 401, 422, 404 (AC-F07-03, 04, 05)`, async () => {
    const cases: Array<[string, string, unknown, unknown]> = [
      ['GET', ticket(LONG), undefined, NO_TICKET],
      ['GET', ticket('%FF'), undefined, NO_TICKET],
      ['GET', ticket('tkt_%C3'), undefined, NO_TICKET],
      ['POST', purchase(LONG), ORDER, NOT_AVAILABLE],
      ['POST', purchase(LONG), { ...ORDER, cardNumber: '123' }, INVALID],
      ['POST', purchase(LONG), '{', INVALID],
      ['POST', purchase('%FF'), ORDER, INVALID],
      ['POST', purchase('%FF'), '{', INVALID],
      ...[onSale, soldOut, cancelled, 'evt_inexistente', LONG, '%FF'].map((event) => ['POST', purchase(event), HUGE, INVALID] as [string, string, unknown, unknown]),
    ];
    for (const [method, path, body, expected] of cases) {
      const label = `${method} ${path.slice(0, 60)} ${JSON.stringify(body)?.slice(0, 90)}`;
      for (const headers of [{}, { 'x-api-key': 'errada' }] as Array<Record<string, string>>) {
        assert.deepEqual(await call(base, method, path, body, headers), UNAUTHORIZED, label);
      }
      assert.deepEqual(await call(base, method, path, body), expected, label);
    }
  });

  test(`${name}: corpo grande enviado em partes, sem Content-Length, tem a mesma resposta`, async () => {
    for (const [headers, expected] of [[{}, UNAUTHORIZED], [KEY, INVALID]] as const) {
      const response = await fetch(base + purchase(onSale), {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: new Blob([JSON.stringify(HUGE)]).stream(),
        duplex: 'half',
      } as RequestInit);
      assert.deepEqual([response.status, await response.json()], expected);
    }
  });

  test(`${name}: corpo inválido vem antes da situação do evento; e-mail com nulo também (AC-F07-03)`, async () => {
    for (const event of [onSale, soldOut, cancelled, 'evt_inexistente']) {
      for (const body of ['{', { ...ORDER, cardNumber: '123' }, { ...ORDER, buyerEmail: 'a\u0000@example.com' }]) {
        assert.deepEqual(await call(base, 'POST', purchase(event), body, {}), UNAUTHORIZED);
        assert.deepEqual(await call(base, 'POST', purchase(event), body), INVALID);
      }
    }
    assert.deepEqual(await call(base, 'POST', purchase(soldOut), ORDER), [409, { error: 'sold_out' }]);
    assert.deepEqual(await call(base, 'POST', purchase(cancelled), ORDER), NOT_AVAILABLE);
  });

  test(`${name}: fora do contrato de parceiros, as recusas do roteador não mudaram`, async () => {
    const notFound = [404, { error: 'not_found' }];
    assert.deepEqual(await call(base, 'GET', `/api/events/${LONG}`), notFound);
    assert.deepEqual(await call(base, 'POST', `/api/events/${LONG}/purchases`, ORDER), notFound);
    assert.deepEqual(await call(base, 'GET', '/api/events/%FF'), INVALID);
    assert.deepEqual(await call(base, 'POST', '/api/auth/login', HUGE), INVALID);
    for (const id of [LONG, '%FF']) {
      assert.deepEqual(await call(base, 'GET', purchase(id)), notFound);
      assert.deepEqual(await call(base, 'POST', ticket(id), ORDER), notFound);
    }
  });

  test(`${name}: a raiz da API de parceiros, com ou sem barra, é 404 not_found, sem redirecionamento`, async () => {
    for (const path of ['/api/partner', '/api/partner?x=1', '/api/partner/', '/api/partner/?x=1', '/api/partners']) {
      for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
        for (const headers of [{}, KEY] as Array<Record<string, string>>) {
          const response = await fetch(base + path, { method, headers, redirect: 'manual' });
          assert.deepEqual([response.status, await response.text()], [404, '{"error":"not_found"}'], `${method} ${path}`);
        }
      }
    }
  });
}

test('as recusas acima não ocuparam vaga', async () => {
  const [, events] = await call(WEB, 'GET', '/api/partner/events');
  assert.equal(events.find((event: { id: string }) => event.id === onSale).availableSeats, 5);
});

test('ingresso do parceiro sai de pendente em até 5 s: 0001 confirmado, 0002 recusado (XF-19)', async () => {
  await Promise.all([[CARDS.approvedFast, 'confirmed'], [CARDS.declinedFast, 'declined']].map(async ([cardNumber, expected]) => {
    const since = Date.now();
    const [, sold] = await call(WEB, 'POST', purchase(onSale), { ...ORDER, cardNumber });
    for (;;) {
      const [, { status }] = await call(WEB, 'GET', ticket(sold.ticketId));
      if (status !== 'pending') return assert.equal(status, expected);
      assert.ok(Date.now() - since < 5_000, 'ainda pendente após 5 s');
      await setTimeout(100);
    }
  }));
});
