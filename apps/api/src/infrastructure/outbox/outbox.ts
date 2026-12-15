import { randomUUID } from 'node:crypto';
import { backoffSeconds, errorSummary } from '../backoff.ts';
import type { Client, Pool } from '../database/pool.ts';

export const LEASE_MS = 15_000;

export interface ClaimedMessage {
  id: string;
  aggregateId: string;
  eventType: string;
  payload: Record<string, unknown>;
  attempts: number;
  /** Identifica esta reivindicação. Se o lease vencer e outro reivindicar, este token deixa de valer. */
  claim: string;
}

/** Um único comando curto: pega mensagens novas e as de lease vencido, sem esperar por outros workers. */
export async function claimMessages(pool: Pool, limit: number, leaseMs = LEASE_MS): Promise<ClaimedMessage[]> {
  const claim = randomUUID();
  const { rows } = await pool.query<Omit<ClaimedMessage, 'claim'>>(
    `UPDATE outbox_events SET status = 'processing', attempts = attempts + 1, locked_by = $1,
       locked_until = now() + make_interval(secs => $2)
     WHERE id IN (
       SELECT id FROM outbox_events
       WHERE (status = 'pending' AND available_at <= now()) OR (status = 'processing' AND locked_until <= now())
       ORDER BY created_at LIMIT $3 FOR UPDATE SKIP LOCKED)
     RETURNING id, aggregate_id AS "aggregateId", event_type AS "eventType", payload, attempts`,
    [claim, leaseMs / 1000, limit],
  );
  return rows.map((row) => ({ ...row, claim }));
}

/** Chamar na transação que grava o efeito. Sem o lease, falha e desfaz o efeito: outro worker é o dono. */
export async function completeMessage(client: Client, message: ClaimedMessage): Promise<void> {
  const { rowCount } = await client.query(
    `UPDATE outbox_events SET status = 'processed', processed_at = now(), locked_by = NULL, locked_until = NULL, last_error = NULL
     WHERE id = $1 AND status = 'processing' AND locked_by = $2`,
    [message.id, message.claim],
  );
  if (rowCount !== 1) throw new Error('lease da mensagem perdido');
}

/** Devolve à fila com espera crescente. Quem já perdeu o lease não altera nada. */
export async function releaseMessage(pool: Pool, message: ClaimedMessage, error: unknown): Promise<void> {
  await pool.query(
    `UPDATE outbox_events SET status = 'pending', locked_by = NULL, locked_until = NULL, last_error = $3,
       available_at = now() + make_interval(secs => $4)
     WHERE id = $1 AND status = 'processing' AND locked_by = $2`,
    [message.id, message.claim, errorSummary(error), backoffSeconds(message.attempts)],
  );
}
