// O worker acabou de ser morto, com cobranças em andamento. O cancelamento não depende dele.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveLogin, statusOf } from '../support/live.ts';
import { cancelSales } from '../support/sales.ts';

test('com o worker morto, cancelar um evento conclui na hora', async () => {
  const [a, p] = [await liveLogin(0), await liveLogin(2)];
  const ticket = (await p.call('GET', '/api/me/tickets')).body.find((t: any) => t.eventName === 'Cancelado sem worker');
  assert.equal(ticket.status, 'pending');
  const start = performance.now();
  assert.equal((await cancelSales(a, ticket.eventId)).status, 200);
  assert.equal(await statusOf(p, ticket.ticketId), 'cancelled');
  assert.ok(performance.now() - start < 2_000);
});
