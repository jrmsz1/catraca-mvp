import { PARTNER_ERRORS, PAYMENT_REQUESTED, type PaymentRequestedPayload, type TicketView } from '@catraca/contracts';
import { HttpError } from '../http/errors.ts';
import { requiredEmail } from '../http/validation.ts';
import { newId } from '../infrastructure/ids.ts';
import type { Client, Pool } from '../infrastructure/database/pool.ts';
import { withTransaction } from '../infrastructure/database/transaction.ts';
import { cardLast4 } from '../payments/card.ts';
import { newTicketCode } from './code.ts';
import { availableSeats, countOccupiedSeats, lockEvent } from './occupancy.ts';

/** `buyerEmail` e `cardNumber` chegam sem confiança: a validação é parte da compra, igual nos dois canais. */
export type PurchaseCommand = { eventId: string; buyerEmail: unknown; cardNumber: unknown } & (
  | { channel: 'web'; participantId: string }
  | { channel: 'partner' }
);

const failure = (code: 'event_not_available' | 'sold_out'): HttpError => new HttpError(PARTNER_ERRORS[code], code);

const MAX_CODE_ATTEMPTS = 5;
const isCodeCollision = (error: unknown): boolean =>
  (error as { code?: string }).code === '23505' && (error as { constraint?: string }).constraint === 'tickets_code_key';

/**
 * Única operação de compra do produto (R06, R07). Ordem das recusas: invalid_request, event_not_available,
 * sold_out. Só retorna depois do commit e nunca espera o gateway.
 */
export async function purchaseTicket(pool: Pool, command: PurchaseCommand, generateCode = newTicketCode): Promise<TicketView> {
  const purchase = {
    eventId: command.eventId,
    channel: command.channel,
    participantId: command.channel === 'web' ? command.participantId : null,
    buyerEmail: requiredEmail(command.buyerEmail),
    last4: cardLast4(command.cardNumber),
  };
  for (let attempt = 1; ; attempt++) {
    const code = generateCode();
    try {
      return await withTransaction(pool, (client) => reserve(client, { ...purchase, code }));
    } catch (error) {
      if (!isCodeCollision(error) || attempt === MAX_CODE_ATTEMPTS) throw error;
    }
  }
}

interface Reservation {
  eventId: string;
  channel: 'web' | 'partner';
  participantId: string | null;
  buyerEmail: string;
  last4: string;
  code: string;
}

/** Ingresso, Saga e Outbox na mesma transação, sob o lock do evento (ADR-003, ADR-004). */
async function reserve(client: Client, purchase: Reservation): Promise<TicketView> {
  const event = await lockEvent(client, purchase.eventId);
  if (event?.status !== 'published') throw failure('event_not_available');
  if (availableSeats(event, await countOccupiedSeats(client, event.id)) <= 0) throw failure('sold_out');

  const ticketId = newId('tkt');
  const sagaId = newId('sag');
  const payload: PaymentRequestedPayload = { ticketId, sagaId, cardLast4: purchase.last4 };
  await client.query(
    `INSERT INTO tickets (id, event_id, code, channel, buyer_email, participant_id, price_cents)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [ticketId, event.id, purchase.code, purchase.channel, purchase.buyerEmail, purchase.participantId, event.priceCents],
  );
  await client.query('INSERT INTO purchase_sagas (id, ticket_id) VALUES ($1, $2)', [sagaId, ticketId]);
  await client.query(
    `INSERT INTO outbox_events (id, aggregate_type, aggregate_id, event_type, payload)
     VALUES ($1, 'purchase_saga', $2, $3, $4)`,
    [newId('obx'), sagaId, PAYMENT_REQUESTED, payload],
  );
  return { ticketId, code: purchase.code, eventId: event.id, status: 'pending', checkedIn: false };
}
