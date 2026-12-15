import type { MyTicketView, TicketView } from '@catraca/contracts';
import { toSaoPaulo } from '../http/time.ts';
import type { Client, Pool } from '../infrastructure/database/pool.ts';

const TICKET_VIEW = `t.id AS "ticketId", t.code, t.event_id AS "eventId", t.status, t.checked_in_at IS NOT NULL AS "checkedIn"`;

/** Ingresso de qualquer canal. Quem chama decide se pode vê-lo. */
export async function getTicketView(db: Client | Pool, ticketId: string): Promise<TicketView | null> {
  const { rows } = await db.query<TicketView>(`SELECT ${TICKET_VIEW} FROM tickets t WHERE t.id = $1`, [ticketId]);
  return rows[0] ?? null;
}

export async function getTicketViewByCode(db: Client | Pool, code: string): Promise<TicketView | null> {
  const { rows } = await db.query<TicketView>(`SELECT ${TICKET_VIEW} FROM tickets t WHERE t.code = $1`, [code]);
  return rows[0] ?? null;
}

/** R09: somente os ingressos da conta, com o preço pago em cada compra. */
export async function listParticipantTickets(pool: Pool, participantId: string): Promise<MyTicketView[]> {
  const { rows } = await pool.query<Omit<MyTicketView, 'startsAt'> & { startsAt: Date }>(
    `SELECT ${TICKET_VIEW}, t.price_cents AS "priceCents", e.name AS "eventName", e.starts_at AS "startsAt"
     FROM tickets t JOIN events e ON e.id = t.event_id
     WHERE t.participant_id = $1 ORDER BY t.created_at DESC, t.id`,
    [participantId],
  );
  return rows.map((row) => ({ ...row, startsAt: toSaoPaulo(row.startsAt) }));
}
