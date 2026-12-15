import type { FastifyInstance } from 'fastify';
import { sessionUser, type Guards } from '../identity/guards.ts';
import type { Pool } from '../infrastructure/database/pool.ts';
import { cancelEvent } from './cancel-event.ts';

export function cancellationRoutes(app: FastifyInstance, { pool, guards }: { pool: Pool; guards: Guards }): void {
  app.post<{ Params: { id: string } }>('/api/organizer/events/:id/cancel', { onRequest: guards.requireOrganizer }, async (request) =>
    cancelEvent(pool, sessionUser(request).id, request.params.id));
}
