import type { FastifyInstance } from 'fastify';
import { sessionUser, type Guards } from '../identity/guards.ts';
import type { Pool } from '../infrastructure/database/pool.ts';
import { createEvent, publishEvent, updateEvent } from './manage-event.ts';
import { getOwnedEvent, listOwnedEvents } from './repository.ts';
import { parseEventPatch, parseNewEvent } from './validation.ts';

export function organizerEventRoutes(app: FastifyInstance, { pool, guards }: { pool: Pool; guards: Guards }): void {
  const onlyOrganizer = { onRequest: guards.requireOrganizer };
  const base = '/api/organizer/events';
  type ById = { Params: { id: string } };

  app.get(base, onlyOrganizer, async (request) => listOwnedEvents(pool, sessionUser(request).id));

  app.post(base, onlyOrganizer, async (request, reply) =>
    reply.code(201).send(await createEvent(pool, sessionUser(request).id, parseNewEvent(request.body))));

  app.get<ById>(`${base}/:id`, onlyOrganizer, async (request) =>
    getOwnedEvent(pool, sessionUser(request).id, request.params.id));

  app.patch<ById>(`${base}/:id`, onlyOrganizer, async (request) =>
    updateEvent(pool, sessionUser(request).id, request.params.id, parseEventPatch(request.body)));

  app.post<ById>(`${base}/:id/publish`, onlyOrganizer, async (request) =>
    publishEvent(pool, sessionUser(request).id, request.params.id));
}
