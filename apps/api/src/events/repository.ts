import type { EventStatus, EventView } from '@catraca/contracts';
import { HttpError } from '../http/errors.ts';
import type { Client, Pool } from '../infrastructure/database/pool.ts';
import { availableSeats, lockEvent, occupiedSeatsSql, type LockedEvent } from '../tickets/occupancy.ts';

interface EventRow {
  id: string;
  name: string;
  venue: string;
  startsAt: Date;
  capacity: number;
  priceCents: number;
  status: EventStatus;
  occupied: number;
}

const notFound = (): HttpError => new HttpError(404, 'not_found');

const SAO_PAULO_OFFSET_MS = 3 * 60 * 60 * 1000;
const toSaoPaulo = (date: Date): string =>
  `${new Date(date.getTime() - SAO_PAULO_OFFSET_MS).toISOString().slice(0, 19)}-03:00`;

async function findEvents(db: Client | Pool, where: string, params: unknown[]): Promise<EventView[]> {
  const { rows } = await db.query<EventRow>(
    `SELECT id, name, venue, starts_at AS "startsAt", capacity, price_cents AS "priceCents", status,
            ${occupiedSeatsSql('events.id')} AS occupied
     FROM events WHERE ${where}`,
    params,
  );
  return rows.map(({ occupied, startsAt, ...event }) => ({
    ...event,
    startsAt: toSaoPaulo(startsAt),
    availableSeats: availableSeats(event, occupied),
  }));
}

/** Evento alheio é indistinguível de inexistente (R13). */
export async function getOwnedEvent(db: Client | Pool, organizerId: string, eventId: string): Promise<EventView> {
  const [event] = await findEvents(db, 'id = $1 AND organizer_id = $2', [eventId, organizerId]);
  if (!event) throw notFound();
  return event;
}

/**
 * Para operações do dono que alteram o evento ou seus ingressos. A posse é imutável e conferida antes
 * do lock: quem não é dono não espera nem bloqueia as vendas do evento. O estado vem do lock.
 */
export async function lockOwnedEvent(client: Client, organizerId: string, eventId: string): Promise<LockedEvent> {
  const { rowCount } = await client.query('SELECT 1 FROM events WHERE id = $1 AND organizer_id = $2', [eventId, organizerId]);
  const event = rowCount ? await lockEvent(client, eventId) : null;
  if (!event) throw notFound();
  return event;
}

export const listOwnedEvents = (pool: Pool, organizerId: string): Promise<EventView[]> =>
  findEvents(pool, 'organizer_id = $1 ORDER BY created_at, id', [organizerId]);

/** R02: a única definição de "à venda" nas listagens da vitrine e da API de parceiros. */
export const listOnSaleEvents = (pool: Pool): Promise<EventView[]> =>
  findEvents(pool, `status = 'published' ORDER BY starts_at, id`, []);

export async function getOnSaleEvent(pool: Pool, eventId: string): Promise<EventView> {
  const [event] = await findEvents(pool, `id = $1 AND status = 'published'`, [eventId]);
  if (!event) throw notFound();
  return event;
}
