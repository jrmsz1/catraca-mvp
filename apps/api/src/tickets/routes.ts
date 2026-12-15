import type { FastifyInstance } from 'fastify';
import { asObject } from '../http/validation.ts';
import { sessionUser, type Guards } from '../identity/guards.ts';
import type { Pool } from '../infrastructure/database/pool.ts';
import { purchaseTicket } from './purchase-ticket.ts';
import { listParticipantTickets } from './views.ts';

export function ticketRoutes(app: FastifyInstance, { pool, guards }: { pool: Pool; guards: Guards }): void {
  const onlyParticipant = { onRequest: guards.requireParticipant };

  app.post<{ Params: { id: string } }>('/api/events/:id/purchases', onlyParticipant, async (request, reply) => {
    const participant = sessionUser(request);
    const { ticketId, code, status } = await purchaseTicket(pool, {
      eventId: request.params.id,
      channel: 'web',
      participantId: participant.id,
      buyerEmail: participant.email,
      cardNumber: asObject(request.body).cardNumber,
    });
    return reply.code(202).send({ ticketId, code, status });
  });

  app.get('/api/me/tickets', onlyParticipant, async (request) => listParticipantTickets(pool, sessionUser(request).id));
}
