import type { EventView } from '@catraca/contracts';
import { HttpError } from '../http/errors.ts';
import { newId } from '../infrastructure/ids.ts';
import type { Pool } from '../infrastructure/database/pool.ts';
import { withTransaction } from '../infrastructure/database/transaction.ts';
import { countOccupiedSeats } from '../tickets/occupancy.ts';
import { getOwnedEvent, lockOwnedEvent } from './repository.ts';
import { assertFuture, type EventInput } from './validation.ts';

const eventCancelled = (): HttpError => new HttpError(409, 'event_cancelled');

export async function createEvent(pool: Pool, organizerId: string, input: EventInput): Promise<EventView> {
  const id = newId('evt');
  await pool.query(
    `INSERT INTO events (id, organizer_id, name, venue, starts_at, capacity, price_cents)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, organizerId, input.name, input.venue, input.startsAt, input.capacity, input.priceCents],
  );
  return getOwnedEvent(pool, organizerId, id);
}

export function updateEvent(pool: Pool, organizerId: string, eventId: string, patch: Partial<EventInput>): Promise<EventView> {
  return withTransaction(pool, async (client) => {
    const event = await lockOwnedEvent(client, organizerId, eventId);
    if (event.status === 'cancelled') throw eventCancelled();
    assertFuture(patch.startsAt ?? event.startsAt);
    const capacity = patch.capacity ?? event.capacity;
    if (capacity < (await countOccupiedSeats(client, eventId))) throw new HttpError(409, 'capacity_below_occupied');
    await client.query(
      `UPDATE events SET name = COALESCE($2, name), venue = COALESCE($3, venue), starts_at = COALESCE($4, starts_at),
         capacity = $5, price_cents = COALESCE($6, price_cents), updated_at = now()
       WHERE id = $1`,
      [eventId, patch.name, patch.venue, patch.startsAt, capacity, patch.priceCents],
    );
    return getOwnedEvent(client, organizerId, eventId);
  });
}

/** Publicar de novo não tem efeito. */
export function publishEvent(pool: Pool, organizerId: string, eventId: string): Promise<EventView> {
  return withTransaction(pool, async (client) => {
    const { status } = await lockOwnedEvent(client, organizerId, eventId);
    if (status === 'cancelled') throw eventCancelled();
    if (status === 'draft') {
      await client.query(
        `UPDATE events SET status = 'published', published_at = now(), updated_at = now() WHERE id = $1`,
        [eventId],
      );
    }
    return getOwnedEvent(client, organizerId, eventId);
  });
}
