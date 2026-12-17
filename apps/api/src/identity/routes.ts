import type { FastifyInstance, FastifyReply } from 'fastify';
import { invalidRequest } from '../http/errors.ts';
import { asObject, requiredEmail, requiredText } from '../http/validation.ts';
import type { Pool } from '../infrastructure/database/pool.ts';
import { sessionUser, type Guards } from './guards.ts';
import { hasNullCharacter } from './secrets.ts';
import { closeSession, expiredSessionCookie, openSession, readSessionToken, sessionCookie } from './sessions.ts';
import { authenticate, registerParticipant, type User } from './users.ts';

const MIN_PASSWORD_LENGTH = 8;

export function identityRoutes(app: FastifyInstance, { pool, guards }: { pool: Pool; guards: Guards }): void {
  async function startSession(reply: FastifyReply, user: User, status: number): Promise<FastifyReply> {
    return reply.code(status).header('set-cookie', sessionCookie(await openSession(pool, user.id))).send(user);
  }

  app.post('/api/auth/signup', async (request, reply) => {
    const body = asObject(request.body);
    const { password } = body;
    const input = { name: requiredText(body.name), email: requiredEmail(body.email) };
    if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH || hasNullCharacter(password)) throw invalidRequest();
    return startSession(reply, await registerParticipant(pool, { ...input, password }), 201);
  });

  app.post('/api/auth/login', async (request, reply) => {
    const body = asObject(request.body);
    const email = requiredEmail(body.email);
    if (typeof body.password !== 'string' || body.password === '') throw invalidRequest();
    return startSession(reply, await authenticate(pool, email, body.password), 200);
  });

  app.post('/api/auth/logout', async (request, reply) => {
    const token = readSessionToken(request.headers.cookie);
    if (token) await closeSession(pool, token);
    return reply.code(204).header('set-cookie', expiredSessionCookie()).send();
  });

  app.get('/api/auth/me', { onRequest: guards.requireUser }, async (request) => sessionUser(request));
}
