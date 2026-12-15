import type { Pool } from '@catraca/api/infrastructure/database/pool.ts';
import { withTransaction } from '@catraca/api/infrastructure/database/transaction.ts';
import { lockEvent } from '@catraca/api/tickets/occupancy.ts';
import type { Session } from './http.ts';

const BASE = '/api/organizer/events';

/** Cria e publica pela API real (F02). */
export async function publishEvent(organizer: Session, capacity: number, priceCents = 10_000, name = 'Show'): Promise<string> {
  const { body } = await organizer.call('POST', BASE, {
    name, venue: 'Bar', startsAt: '2030-01-15T21:00:00-03:00', capacity, priceCents,
  });
  await organizer.call('POST', `${BASE}/${body.id}/publish`);
  return body.id;
}

export const editEvent = (organizer: Session, id: string, patch: object) => organizer.call('PATCH', `${BASE}/${id}`, patch);

export const buy = (buyer: Session, eventId: string, last4 = '0001') =>
  buyer.call('POST', `/api/events/${eventId}/purchases`, { cardNumber: `400000000000${last4}` });

/**
 * FIXTURE: reproduz a transação que F04 vai implementar (ADR-003 e ADR-005), para F03 provar que resiste a ela.
 * Não certifica o cancelamento do produto.
 */
export const cancelFixture = (pool: Pool, eventId: string): Promise<void> =>
  withTransaction(pool, async (client) => {
    await lockEvent(client, eventId);
    await client.query(`UPDATE events SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, [eventId]);
    await client.query(
      `UPDATE tickets SET status = CASE status WHEN 'confirmed' THEN 'refunded' ELSE 'cancelled' END
       WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
      [eventId],
    );
    await client.query(
      `UPDATE purchase_sagas SET state = 'cancelled', version = version + 1
       WHERE state IN ('requested', 'processing') AND ticket_id IN (SELECT id FROM tickets WHERE event_id = $1)`,
      [eventId],
    );
  });

/** Tudo que precisa valer sobre vendas em qualquer instante; devolve as violações encontradas. */
export async function salesViolations(pool: Pool): Promise<unknown[]> {
  const { rows } = await pool.query(`
    SELECT 'ocupação acima da lotação' AS problema, e.id FROM events e
      WHERE (SELECT count(*) FROM tickets t WHERE t.event_id = e.id AND t.status IN ('pending', 'confirmed')) > e.capacity
    UNION ALL SELECT 'ingresso sem Saga ou sem Outbox', t.id FROM tickets t
      LEFT JOIN purchase_sagas s ON s.ticket_id = t.id LEFT JOIN outbox_events o ON o.aggregate_id = s.id WHERE o.id IS NULL
    UNION ALL SELECT 'Outbox sem Saga', o.id FROM outbox_events o
      LEFT JOIN purchase_sagas s ON s.id = o.aggregate_id WHERE s.id IS NULL
    UNION ALL SELECT 'ingresso ativo em evento cancelado', t.id FROM tickets t
      JOIN events e ON e.id = t.event_id WHERE e.status = 'cancelled' AND t.status IN ('pending', 'confirmed')
    UNION ALL SELECT 'Saga contradiz o ingresso', t.id FROM tickets t JOIN purchase_sagas s ON s.ticket_id = t.id
      WHERE NOT CASE t.status WHEN 'pending' THEN s.state IN ('requested', 'processing') WHEN 'confirmed' THEN s.state = 'approved'
        WHEN 'refunded' THEN s.state = 'approved' WHEN 'declined' THEN s.state = 'declined'
        ELSE s.state IN ('cancelled', 'compensated') END`);
  return rows;
}
