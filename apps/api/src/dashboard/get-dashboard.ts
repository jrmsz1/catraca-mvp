import type { DashboardView, EventStatus } from '@catraca/contracts';
import { HttpError } from '../http/errors.ts';
import type { Client, Pool } from '../infrastructure/database/pool.ts';
import { availableSeats, occupiedSeatsSql } from '../tickets/occupancy.ts';

interface DashboardRow extends Omit<DashboardView, 'availableSeats' | 'revenueCents'> {
  status: EventStatus;
  capacity: number;
  occupied: number;
  /** `sum` é bigint, que o driver entrega como texto. */
  revenueCents: string;
}

/**
 * R12, a única fórmula de receita: preço pago em cada ingresso confirmado, nunca o preço atual do evento.
 * Um só comando, portanto um só snapshot: evento e ingressos nunca aparecem de momentos diferentes, e a
 * leitura não espera nem segura nenhum lock. Evento alheio é indistinguível de inexistente (R13).
 */
export async function getDashboard(db: Client | Pool, organizerId: string, eventId: string): Promise<DashboardView> {
  const { rows } = await db.query<DashboardRow>(
    `SELECT e.status, e.capacity, ${occupiedSeatsSql('e.id')} AS occupied,
            count(*) FILTER (WHERE t.status = 'confirmed')::int AS confirmed,
            count(*) FILTER (WHERE t.status = 'pending')::int AS pending,
            count(*) FILTER (WHERE t.status = 'confirmed' AND t.checked_in_at IS NOT NULL)::int AS "checkedIn",
            coalesce(sum(t.price_cents) FILTER (WHERE t.status = 'confirmed'), 0) AS "revenueCents",
            count(*) FILTER (WHERE t.status = 'refunded')::int AS refunded
     FROM events e LEFT JOIN tickets t ON t.event_id = e.id
     WHERE e.id = $1 AND e.organizer_id = $2 GROUP BY e.id`,
    [eventId, organizerId],
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, 'not_found');
  return {
    confirmed: row.confirmed,
    pending: row.pending,
    checkedIn: row.checkedIn,
    availableSeats: availableSeats(row, row.occupied),
    revenueCents: Number(row.revenueCents),
    refunded: row.refunded,
  };
}
