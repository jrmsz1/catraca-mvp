// O worker voltou: conclui o que estava guardado. Em seguida, uma compra lenta fica em curso para a próxima queda.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { liveLogin, waitOutcome } from '../support/live.ts';
import { buy } from '../support/sales.ts';

test('pagamento pendente é concluído após a volta do worker', async () => {
  const p = await liveLogin(2);
  const mine = (await p.call('GET', '/api/me/tickets')).body.filter((t: any) => t.eventName === 'Recuperação');
  assert.equal(mine.length, 1);
  assert.equal((await waitOutcome(p, mine[0].ticketId, Date.now(), 10)).status, 'confirmed');
  assert.equal((await buy(p, mine[0].eventId, '0003')).status, 202);
  await setTimeout(5_000); // tempo para a cobrança lenta entrar em andamento
});
