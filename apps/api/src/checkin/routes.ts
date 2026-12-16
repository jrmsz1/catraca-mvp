import type { FastifyInstance } from 'fastify';
import { asObject, requiredText } from '../http/validation.ts';
import { sessionUser, type Guards } from '../identity/guards.ts';
import type { Pool } from '../infrastructure/database/pool.ts';
import { checkInTicket } from './check-in-ticket.ts';

/** Recusar a entrada é resultado de negócio: toda avaliação responde 200 com a mensagem de R10. */
export function checkinRoutes(app: FastifyInstance, { pool, guards }: { pool: Pool; guards: Guards }): void {
  app.post<{ Params: { id: string } }>('/api/organizer/events/:id/checkins', { onRequest: guards.requireOrganizer }, async (request) => {
    const typed = requiredText(asObject(request.body).code).toUpperCase();
    const { code, message } = await checkInTicket(pool, sessionUser(request).id, request.params.id, typed);
    return { outcome: code, message };
  });
}
