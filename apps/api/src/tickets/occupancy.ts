// Núcleo compartilhado da regra de lotação (R05/R07). F02, F03, F04, F06 e F07 usam estas funções;
// nenhuma feature escreve a própria contagem. Protocolo completo: ADR-003.
import { SEAT_OCCUPYING_STATUSES, type EventStatus } from '@catraca/contracts';
import type { Client, Pool } from '../infrastructure/database/pool.ts';

export interface LockedEvent {
  id: string;
  organizerId: string;
  status: EventStatus;
  capacity: number;
  priceCents: number;
  startsAt: Date;
}

/** Primeiro lock de toda transação que altera ocupação, lotação ou estado do evento. */
export async function lockEvent(client: Client, eventId: string): Promise<LockedEvent | null> {
  const { rows } = await client.query<LockedEvent>(
    `SELECT id, organizer_id AS "organizerId", status, capacity, price_cents AS "priceCents",
            starts_at AS "startsAt"
     FROM events WHERE id = $1 FOR UPDATE`,
    [eventId],
  );
  return rows[0] ?? null;
}

/**
 * A única contagem de vagas ocupadas, como expressão SQL. Leituras que trazem o evento junto a usam
 * no mesmo comando, para que lotação e ocupação venham do mesmo snapshot.
 */
export const occupiedSeatsSql = (eventId: string): string =>
  `(SELECT count(*)::int FROM tickets WHERE event_id = ${eventId} AND status IN (${SEAT_OCCUPYING_STATUSES.map((s) => `'${s}'`).join(', ')}))`;

/**
 * Para decidir uma escrita, chame depois de lockEvent e como comando separado: em READ COMMITTED
 * o snapshot é por comando, e juntar lock e contagem no mesmo SELECT contaria dados antigos.
 */
export async function countOccupiedSeats(client: Client | Pool, eventId: string): Promise<number> {
  const { rows } = await client.query<{ occupied: number }>(
    `SELECT ${occupiedSeatsSql('$1')} AS occupied`,
    [eventId],
  );
  return rows[0]!.occupied;
}

export function availableSeats(event: Pick<LockedEvent, 'status' | 'capacity'>, occupied: number): number {
  return event.status === 'cancelled' ? 0 : event.capacity - occupied;
}
