// Process manager do pagamento, uma Saga por ingresso (ADR-005). Toda entrada pode se repetir sem repetir o efeito.
import { PAYMENT_REQUESTED, type EventStatus, type PaymentOutcome, type SagaState, type TicketStatus } from '@catraca/contracts';
import type { Gateway } from '../../payments/fake-gateway.ts';
import { lockEvent } from '../../tickets/occupancy.ts';
import { backoffSeconds, errorSummary } from '../backoff.ts';
import type { Pool } from '../database/pool.ts';
import { withTransaction } from '../database/transaction.ts';
import { newId } from '../ids.ts';
import { completeMessage, type ClaimedMessage } from '../outbox/outbox.ts';
import { decideSettlement } from './settlement.ts';

/** Registra a cobrança no gateway e conclui a mensagem, na mesma transação. */
export async function dispatchPayment(pool: Pool, gateway: Gateway, message: ClaimedMessage): Promise<void> {
  if (message.eventType !== PAYMENT_REQUESTED) throw new Error(`evento desconhecido: ${message.eventType}`);
  const sagaId = message.aggregateId;

  await withTransaction(pool, async (client) => {
    const { rows } = await client.query<{ state: SagaState }>('SELECT state FROM purchase_sagas WHERE id = $1 FOR UPDATE', [sagaId]);
    if (!rows[0]) throw new Error(`Saga inexistente: ${sagaId}`);
    if (rows[0].state === 'requested') {
      const { cardLast4 } = message.payload;
      if (typeof cardLast4 !== 'string' || !/^[0-9]{4}$/.test(cardLast4)) throw new Error('mensagem sem os dígitos do cartão');
      const { outcome, latencyMs } = gateway(cardLast4);
      await client.query(
        `INSERT INTO payment_attempts (id, saga_id, idempotency_key, planned_outcome, due_at, available_at)
         VALUES ($1, $2, $3, $4, now() + make_interval(secs => $5), now() + make_interval(secs => $5))
         ON CONFLICT DO NOTHING`,
        [newId('pay'), sagaId, `payment:${sagaId}`, outcome, latencyMs / 1000],
      );
      await client.query(`UPDATE purchase_sagas SET state = 'processing', version = version + 1, updated_at = now()
         WHERE id = $1 AND state = 'requested'`, [sagaId]);
    } else if (rows[0].state === 'cancelled') {
      // Evento cancelado antes do despacho: conclui sem cobrar. Com cobrança em curso, quem conclui é o desfecho.
      await client.query(
        `UPDATE purchase_sagas SET completed_at = now(), version = version + 1, updated_at = now()
         WHERE id = $1 AND state = 'cancelled' AND completed_at IS NULL AND NOT EXISTS (SELECT 1 FROM payment_attempts WHERE saga_id = $1)`,
        [sagaId],
      );
    }
    await completeMessage(client, message);
  });
}

/** Cobranças cuja resposta já chegou. Sem lock: a decisão é refeita em settlePayment. */
export async function listDuePayments(pool: Pool, limit: number): Promise<string[]> {
  const { rows } = await pool.query<{ id: string }>(
    `SELECT id FROM payment_attempts WHERE status = 'scheduled' AND available_at <= now() ORDER BY available_at LIMIT $1`,
    [limit],
  );
  return rows.map((row) => row.id);
}

/** Aplica o desfecho. Locks na ordem global: evento, ingresso, Saga, tentativa (ADR-003). */
export async function settlePayment(pool: Pool, attemptId: string): Promise<void> {
  await withTransaction(pool, async (client) => {
    const { rows: ids } = await client.query<{ eventId: string; ticketId: string; sagaId: string }>(
      `SELECT t.event_id AS "eventId", t.id AS "ticketId", s.id AS "sagaId"
       FROM payment_attempts a JOIN purchase_sagas s ON s.id = a.saga_id JOIN tickets t ON t.id = s.ticket_id WHERE a.id = $1`,
      [attemptId],
    );
    if (!ids[0]) throw new Error(`cobrança inexistente: ${attemptId}`);
    const { eventId, ticketId, sagaId } = ids[0];

    const event: { status: EventStatus } = (await lockEvent(client, eventId))!;
    const ticket = (await client.query<{ status: TicketStatus }>('SELECT status FROM tickets WHERE id = $1 FOR UPDATE', [ticketId])).rows[0]!;
    await client.query('SELECT 1 FROM purchase_sagas WHERE id = $1 FOR UPDATE', [sagaId]);
    const { rows: due } = await client.query<{ outcome: PaymentOutcome }>(
      `SELECT planned_outcome AS outcome FROM payment_attempts WHERE id = $1 AND status = 'scheduled' AND due_at <= now() FOR UPDATE`,
      [attemptId],
    );
    if (!due[0]) return; // outro worker já aplicou

    const next = decideSettlement(event.status, ticket.status, due[0].outcome);
    if (next.ticket !== ticket.status) {
      await client.query(`UPDATE tickets SET status = $2, updated_at = now() WHERE id = $1 AND status = 'pending'`, [ticketId, next.ticket]);
    }
    await client.query(
      `UPDATE purchase_sagas SET state = $2, version = version + 1, updated_at = now(), completed_at = now()
       WHERE id = $1 AND state IN ('processing', 'cancelled') AND completed_at IS NULL`,
      [sagaId, next.saga],
    );
    await client.query(`UPDATE payment_attempts SET status = 'settled', completed_at = now(), last_error = NULL WHERE id = $1`, [attemptId]);
  });
}

export async function postponeSettlement(pool: Pool, attemptId: string, error: unknown): Promise<void> {
  const { rows } = await pool.query<{ attempts: number }>('SELECT attempts FROM payment_attempts WHERE id = $1', [attemptId]);
  await pool.query(
    `UPDATE payment_attempts SET attempts = attempts + 1, last_error = $2, available_at = now() + make_interval(secs => $3)
     WHERE id = $1 AND status = 'scheduled'`,
    [attemptId, errorSummary(error), backoffSeconds((rows[0]?.attempts ?? 0) + 1)],
  );
}
