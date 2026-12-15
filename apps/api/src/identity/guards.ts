import type { UserRole } from '@catraca/contracts';
import type { FastifyRequest } from 'fastify';
import { HttpError } from '../http/errors.ts';
import type { Pool } from '../infrastructure/database/pool.ts';
import { findSessionUser, readSessionToken } from './sessions.ts';
import type { User } from './users.ts';

declare module 'fastify' {
  interface FastifyRequest {
    user: User | null;
  }
}

export type Guard = (request: FastifyRequest) => Promise<void>;
export interface Guards {
  requireUser: Guard;
  requireParticipant: Guard;
  requireOrganizer: Guard;
}

/** Usar em `onRequest`: o acesso é decidido antes de ler o corpo ou consultar qualquer dado. */
export function createGuards(pool: Pool): Guards {
  const guard = (role?: UserRole): Guard => async (request) => {
    const token = readSessionToken(request.headers.cookie);
    const user = token ? await findSessionUser(pool, token) : null;
    if (!user) throw new HttpError(401, 'unauthorized');
    if (role && user.role !== role) throw new HttpError(403, 'forbidden');
    request.user = user;
  };
  return { requireUser: guard(), requireParticipant: guard('participant'), requireOrganizer: guard('organizer') };
}

/** Usuário da sessão em rota protegida. Rota sem guarda falha em vez de seguir anônima. */
export function sessionUser(request: FastifyRequest): User {
  if (!request.user) throw new Error('rota sem guarda de autenticação');
  return request.user;
}
