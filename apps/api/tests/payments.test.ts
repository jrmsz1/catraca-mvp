import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EVENT_STATUSES, TICKET_STATUSES, TICKET_TRANSITIONS, type PaymentOutcome } from '@catraca/contracts';
import { backoffSeconds } from '../src/infrastructure/backoff.ts';
import { decideSettlement } from '../src/infrastructure/saga/settlement.ts';
import { fakeGateway } from '../src/payments/fake-gateway.ts';

test('gateway segue a tabela do enunciado em 5 mil sorteios por final', () => {
  const table: Array<[string, PaymentOutcome, number, number]> = [
    ['0001', 'approved', 2_000, 5_000], ['0002', 'declined', 2_000, 5_000], ['0003', 'approved', 30_000, 40_000],
    ['0004', 'declined', 30_000, 40_000], ['9999', 'declined', 2_000, 5_000], ['0000', 'declined', 2_000, 5_000],
  ];
  for (const [last4, outcome, min, max] of table) {
    for (let i = 0; i < 5_000; i++) {
      const charge = fakeGateway(last4);
      assert.equal(charge.outcome, outcome);
      assert.ok(charge.latencyMs >= min && charge.latencyMs <= max, `${last4}: ${charge.latencyMs}`);
    }
    // Extremos do sorteio: o mínimo é o do enunciado e o máximo deixa folga para o worker.
    assert.equal(fakeGateway(last4, (low) => low).latencyMs, min);
    assert.equal(fakeGateway(last4, (_low, high) => high - 1).latencyMs, max === 5_000 ? 4_000 : 38_000);
  }
});

test('desfecho em todas as combinações de evento, ingresso e resposta', () => {
  assert.deepEqual(decideSettlement('published', 'pending', 'approved'), { ticket: 'confirmed', saga: 'approved' });
  assert.deepEqual(decideSettlement('published', 'pending', 'declined'), { ticket: 'declined', saga: 'declined' });
  assert.deepEqual(decideSettlement('cancelled', 'pending', 'approved'), { ticket: 'cancelled', saga: 'compensated' });
  assert.deepEqual(decideSettlement('cancelled', 'cancelled', 'approved'), { ticket: 'cancelled', saga: 'compensated' });
  assert.deepEqual(decideSettlement('cancelled', 'cancelled', 'declined'), { ticket: 'cancelled', saga: 'cancelled' });
  for (const event of EVENT_STATUSES) {
    for (const ticket of TICKET_STATUSES) {
      for (const outcome of ['approved', 'declined'] as const) {
        const next = decideSettlement(event, ticket, outcome);
        const label = `${event}/${ticket}/${outcome}`;
        if (ticket === 'pending') assert.ok(TICKET_TRANSITIONS.pending.includes(next.ticket), label);
        else assert.equal(next.ticket, ticket, label);
        if (event === 'cancelled') assert.ok(ticket === 'confirmed' || next.ticket !== 'confirmed', label);
      }
    }
  }
});

test('espera entre tentativas cresce de 1 a 30 s e nunca passa disso', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 1_000].map(backoffSeconds), [1, 2, 4, 8, 16, 30, 30]);
});
