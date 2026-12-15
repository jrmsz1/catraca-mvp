// Modo padrão do produto, sem nenhum parâmetro de teste: latências do enunciado medidas pelo cliente.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { liveLogin, statusOf, waitOutcome } from '../support/live.ts';
import { buy, publishEvent } from '../support/sales.ts';

test('cada final de cartão responde na faixa do enunciado, e os lentos não atrasam os rápidos', async () => {
  const [a, p] = [await liveLogin(0), await liveLogin(2)];
  const event = await publishEvent(a, 100, 10_000, 'Latência');
  const purchase = async (last4: string) => {
    const since = Date.now();
    const { status, body } = await buy(p, event, last4);
    const responseMs = Date.now() - since;
    assert.equal(status, 202);
    assert.ok(responseMs < 1_000, `compra respondeu em ${responseMs} ms`);
    return { last4, since, ticket: body.ticketId as string };
  };
  const slow = [];
  for (const last4 of ['0003', '0004', ...Array(20).fill('0003')]) slow.push(await purchase(last4));
  const fast = await Promise.all(['0001', '0001', '0001', '0001', '0001', '0002', '9999'].map(purchase));

  const log: string[] = [];
  const check = async ({ last4, since, ticket }: (typeof fast)[number], expected: string, min: number, max: number) => {
    const { status, seconds } = await waitOutcome(p, ticket, since, max + 10);
    log.push(`${last4}=${status} ${seconds.toFixed(1)}s`);
    assert.equal(status, expected, last4);
    assert.ok(seconds >= min && seconds <= max, `${last4}: ${seconds} s`);
  };
  await Promise.all(fast.map((f) => check(f, f.last4 === '0001' ? 'confirmed' : 'declined', 2, 5)));
  for (const { ticket } of slow) assert.equal(await statusOf(p, ticket), 'pending');
  await Promise.all(slow.map((s) => check(s, s.last4 === '0003' ? 'confirmed' : 'declined', 30, 40)));
  console.log('tempos observados:', log.join(', '));
});
