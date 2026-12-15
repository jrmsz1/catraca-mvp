import type { FastifyInstance } from 'fastify';
import type { Pool } from '../infrastructure/database/pool.ts';
import { getOnSaleEvent, listOnSaleEvents } from './repository.ts';

export function publicEventRoutes(app: FastifyInstance, { pool }: { pool: Pool }): void {
  app.get('/api/events', async () => listOnSaleEvents(pool));
  app.get<{ Params: { id: string } }>('/api/events/:id', async (request) => getOnSaleEvent(pool, request.params.id));
}
