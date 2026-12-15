import type { Pool } from '@catraca/api/infrastructure/database/pool.ts';
import { claimMessages, releaseMessage } from '@catraca/api/infrastructure/outbox/outbox.ts';
import { dispatchPayment, listDuePayments, postponeSettlement, settlePayment } from '@catraca/api/infrastructure/saga/payment-saga.ts';
import { fakeGateway, type Gateway } from '@catraca/api/payments/fake-gateway.ts';
import { startLoop, type Loop } from './loop.ts';

export interface WorkerOptions {
  gateway?: Gateway;
  pollMs?: number;
  /** Máximo de itens simultâneos em cada laço. */
  concurrency?: number;
}

/** Dois laços independentes (ADR-007). Nenhum deles espera o gateway, então pagamento lento não atrasa rápido. */
export function startPaymentWorker(pool: Pool, { gateway = fakeGateway, pollMs = 200, concurrency = 10 }: WorkerOptions = {}): Loop[] {
  const report = (what: string, id: string, error: unknown) =>
    console.error(`${what} ${id} falhou e será repetido:`, error instanceof Error ? error.message : error);

  const dispatch = startLoop('payment-dispatch', pollMs, async () => {
    const messages = await claimMessages(pool, concurrency);
    await Promise.all(messages.map((message) =>
      dispatchPayment(pool, gateway, message).catch(async (error) => {
        report('despacho', message.id, error);
        await releaseMessage(pool, message, error);
      })));
    return { handled: messages.length, limit: concurrency };
  });

  const settlement = startLoop('payment-settlement', pollMs, async () => {
    const attempts = await listDuePayments(pool, concurrency);
    await Promise.all(attempts.map((id) =>
      settlePayment(pool, id).catch(async (error) => {
        report('desfecho', id, error);
        await postponeSettlement(pool, id, error);
      })));
    return { handled: attempts.length, limit: concurrency };
  });

  return [dispatch, settlement];
}
