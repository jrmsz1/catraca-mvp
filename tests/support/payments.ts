// Conduz o pagamento sem worker nem espera, pela Saga real: o teste escolhe quando cada resposta chega.
import type { Pool } from '@catraca/api/infrastructure/database/pool.ts';
import { claimMessages } from '@catraca/api/infrastructure/outbox/outbox.ts';
import { dispatchPayment, settlePayment } from '@catraca/api/infrastructure/saga/payment-saga.ts';
import { fakeGateway, type Gateway } from '@catraca/api/payments/fake-gateway.ts';

const instant: Gateway = (last4) => ({ ...fakeGateway(last4), latencyMs: 0 });

/** Envia ao gateway todas as compras à espera; os ingressos continuam pendentes. */
export async function dispatchPurchases(pool: Pool): Promise<void> {
  for (const message of await claimMessages(pool, 10_000)) await dispatchPayment(pool, instant, message);
}

/**
 * Aplica a resposta do gateway ao ingresso, já enviado ou não. Sob disputa pode não haver cobrança a
 * aplicar: o evento foi cancelado antes do envio, ou outra chamada está enviando. Nesse caso, nada muda.
 */
export async function settleTicket(pool: Pool, ticketId: string): Promise<void> {
  await dispatchPurchases(pool);
  const { rows } = await pool.query<{ id: string }>(
    'SELECT a.id FROM payment_attempts a JOIN purchase_sagas s ON s.id = a.saga_id WHERE s.ticket_id = $1', [ticketId]);
  if (rows[0]) await settlePayment(pool, rows[0].id);
}
