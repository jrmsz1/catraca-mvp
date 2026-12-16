import { PARTNER_ERRORS, type PartnerEvent, type PartnerPurchaseResponse, type TicketView } from '@catraca/contracts';
import type { FastifyInstance } from 'fastify';
import { listOnSaleEvents } from '../events/repository.ts';
import { HttpError } from '../http/errors.ts';
import type { Pool } from '../infrastructure/database/pool.ts';
import { purchaseTicket } from '../tickets/purchase-ticket.ts';
import { getTicketView } from '../tickets/views.ts';
import { requirePartnerKey } from './auth.ts';
import { parsePurchase } from './validation.ts';

/** Contrato fixo do enunciado: cada resposta tem só os campos listados nele. */
export function partnerRoutes(app: FastifyInstance, { pool }: { pool: Pool }): void {
  app.register(async (partner) => {
    partner.addHook('onRequest', requirePartnerKey(pool));

    partner.get('/events', async (): Promise<PartnerEvent[]> =>
      (await listOnSaleEvents(pool)).map(({ id, name, startsAt, priceCents, availableSeats }) =>
        ({ id, name, startsAt, priceCents, availableSeats })));

    partner.post<{ Params: { eventId: string } }>('/events/:eventId/purchases', async (request, reply) => {
      const purchase = parsePurchase(request.body);
      const { ticketId, code } = await purchaseTicket(pool, { eventId: request.params.eventId, channel: 'partner', ...purchase });
      return reply.code(202).send({ ticketId, code, status: 'pending' } satisfies PartnerPurchaseResponse);
    });

    partner.get<{ Params: { ticketId: string } }>('/tickets/:ticketId', async (request): Promise<TicketView> => {
      const ticket = await getTicketView(pool, request.params.ticketId);
      if (!ticket) throw new HttpError(PARTNER_ERRORS.ticket_not_found, 'ticket_not_found');
      const { ticketId, code, eventId, status, checkedIn } = ticket;
      return { ticketId, code, eventId, status, checkedIn };
    });
  }, { prefix: '/api/partner' });
}
