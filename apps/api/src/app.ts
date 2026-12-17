import Fastify, { type FastifyInstance, type FastifyReply } from 'fastify';
import { cancellationRoutes } from './cancellation/routes.ts';
import { checkinRoutes } from './checkin/routes.ts';
import { dashboardRoutes } from './dashboard/routes.ts';
import { organizerEventRoutes } from './events/organizer-routes.ts';
import { publicEventRoutes } from './events/public-routes.ts';
import { installErrorHandling, sendProtocolError, sendRouterError } from './http/errors.ts';
import { createGuards } from './identity/guards.ts';
import { identityRoutes } from './identity/routes.ts';
import type { Pool } from './infrastructure/database/pool.ts';
import { partnerRoutes } from './partner/routes.ts';
import { routablePartnerUrl } from './partner/url.ts';
import { ticketRoutes } from './tickets/routes.ts';

export function buildApp({ pool, logger = false }: { pool: Pool; logger?: boolean }): FastifyInstance {
  const app = Fastify({
    logger,
    rewriteUrl: (request) => routablePartnerUrl(request.url ?? '/'),
    frameworkErrors: (error, _request, reply) => sendRouterError(error, reply as unknown as FastifyReply),
    clientErrorHandler: sendProtocolError,
    // Requisição sem Host segue para as rotas, em vez do 400 sem corpo do Node.
    http: { requireHostHeader: false },
    // No encerramento, requisição em curso termina normalmente; o pool só fecha depois (onClose).
    return503OnClosing: false,
  });
  installErrorHandling(app);
  app.decorateRequest('user', null);
  // Recarregar a página precisa mostrar o estado atual, e respostas privadas não podem ficar em cache.
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('cache-control', 'no-store');
  });

  app.get('/api/health', async (request, reply) => {
    try {
      await pool.query('SELECT 1 FROM schema_migrations LIMIT 1');
      return { status: 'ok' };
    } catch (error) {
      request.log.error(error);
      return reply.code(503).send({ status: 'unavailable' });
    }
  });

  const guards = createGuards(pool);
  identityRoutes(app, { pool, guards });
  organizerEventRoutes(app, { pool, guards });
  publicEventRoutes(app, { pool });
  partnerRoutes(app, { pool });
  ticketRoutes(app, { pool, guards });
  cancellationRoutes(app, { pool, guards });
  checkinRoutes(app, { pool, guards });
  dashboardRoutes(app, { pool, guards });
  return app;
}
