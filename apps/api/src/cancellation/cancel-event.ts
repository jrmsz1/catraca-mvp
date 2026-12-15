import type { EventView } from '@catraca/contracts';
import { getOwnedEvent, lockOwnedEvent } from '../events/repository.ts';
import { HttpError } from '../http/errors.ts';
import type { Client, Pool } from '../infrastructure/database/pool.ts';
import { withTransaction } from '../infrastructure/database/transaction.ts';

/**
 * R11: cancelamento irreversível, numa transação local curta. Não consulta nem espera o gateway.
 * Repetir em evento já cancelado devolve o evento sem escrever nada.
 */
export function cancelEvent(pool: Pool, organizerId: string, eventId: string): Promise<EventView> {
  return withTransaction(pool, async (client) => {
    const { status } = await lockOwnedEvent(client, organizerId, eventId);
    if (status === 'draft') throw new HttpError(409, 'event_not_published');
    if (status === 'published') await cancelLocked(client, eventId);
    return getOwnedEvent(client, organizerId, eventId);
  });
}

/** Ordem global de locks: evento (já travado), ingressos por id, Sagas (ADR-003). */
async function cancelLocked(client: Client, eventId: string): Promise<void> {
  await client.query(`UPDATE events SET status = 'cancelled', cancelled_at = now(), updated_at = now() WHERE id = $1`, [eventId]);
  const { rows } = await client.query<{ id: string }>(
    `SELECT id FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed') ORDER BY id FOR UPDATE`,
    [eventId],
  );
  const ids = rows.map((row) => row.id);
  await client.query(
    `UPDATE tickets SET status = CASE status WHEN 'confirmed' THEN 'refunded' ELSE 'cancelled' END, updated_at = now()
     WHERE id = ANY($1) AND status IN ('pending', 'confirmed')`,
    [ids],
  );
  // A Saga fica em aberto até o worker saber o que houve com a cobrança: nenhuma, recusada ou a compensar (ADR-005).
  await client.query(
    `UPDATE purchase_sagas SET state = 'cancelled', version = version + 1, updated_at = now()
     WHERE ticket_id = ANY($1) AND state IN ('requested', 'processing')`,
    [ids],
  );
}
