import type { PartnerEvent } from '@catraca/contracts';
import type { FastifyInstance } from 'fastify';
import { listOnSaleEvents } from '../events/repository.ts';
import type { Pool } from '../infrastructure/database/pool.ts';
import { requirePartnerKey } from './auth.ts';

/** Contrato fixo do enunciado: cada resposta tem só os campos listados nele. */
export function partnerRoutes(app: FastifyInstance, { pool }: { pool: Pool }): void {
  app.register(async (partner) => {
    partner.addHook('onRequest', requirePartnerKey(pool));

    partner.get('/events', async (): Promise<PartnerEvent[]> =>
      (await listOnSaleEvents(pool)).map(({ id, name, startsAt, priceCents, availableSeats }) =>
        ({ id, name, startsAt, priceCents, availableSeats })));
  }, { prefix: '/api/partner' });
}
