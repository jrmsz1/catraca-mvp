import type { FastifyInstance } from 'fastify';
import { sessionUser, type Guards } from '../identity/guards.ts';
import type { Pool } from '../infrastructure/database/pool.ts';
import { getDashboard } from './get-dashboard.ts';

export function dashboardRoutes(app: FastifyInstance, { pool, guards }: { pool: Pool; guards: Guards }): void {
  app.get<{ Params: { id: string } }>('/api/organizer/events/:id/dashboard', { onRequest: guards.requireOrganizer }, async (request) =>
    getDashboard(pool, sessionUser(request).id, request.params.id));
}
