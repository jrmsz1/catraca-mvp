import { PARTNER_API_KEY_HEADER, PARTNER_ERRORS } from '@catraca/contracts';
import type { FastifyRequest } from 'fastify';
import { HttpError } from '../http/errors.ts';
import { hashToken } from '../identity/secrets.ts';
import type { Pool } from '../infrastructure/database/pool.ts';

/** Usar em `onRequest`: a chave é conferida antes de ler o corpo. O banco só conhece o hash dela. */
export const requirePartnerKey = (pool: Pool) => async (request: FastifyRequest): Promise<void> => {
  const key = request.headers[PARTNER_API_KEY_HEADER];
  const known = typeof key === 'string' && key !== ''
    && (await pool.query('SELECT 1 FROM partner_api_keys WHERE key_hash = $1', [hashToken(key)])).rowCount === 1;
  if (!known) throw new HttpError(PARTNER_ERRORS.unauthorized, 'unauthorized');
};
