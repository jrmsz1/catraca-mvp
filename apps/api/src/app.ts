import Fastify, { type FastifyInstance } from 'fastify';
import type { Pool } from './infrastructure/database/pool.ts';

export function buildApp(deps: { pool: Pick<Pool, 'query'>; logger?: boolean }): FastifyInstance {
  const app = Fastify({ logger: deps.logger ?? false });

  app.get('/api/health', async (request, reply) => {
    try {
      await deps.pool.query('SELECT 1 FROM schema_migrations LIMIT 1');
      return { status: 'ok' };
    } catch (error) {
      request.log.error(error);
      return reply.code(503).send({ status: 'unavailable' });
    }
  });

  return app;
}
