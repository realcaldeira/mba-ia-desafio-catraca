import { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { requireOrganizer } from '../auth/middlewares.js';
import {
  DomainError,
  createEvent,
  getOrganizerEvent,
  getPublicEvent,
  listOrganizerEvents,
  listPublicEvents,
  publishEvent,
  updateEvent
} from '../services/event.service.js';

const eventBodySchema = z.object({
  name: z.string().trim().min(1),
  startsAt: z.string().min(1),
  location: z.string().trim().min(1),
  capacity: z.number().int(),
  priceCents: z.number().int()
});

function handleDomainError(err: unknown, reply: FastifyReply) {
  if (err instanceof DomainError) {
    return reply.code(err.statusCode).send({ error: err.code });
  }
  throw err;
}

export async function eventsRoutes(app: FastifyInstance): Promise<void> {
  app.get('/api/events', async (_request, reply) => {
    const events = await listPublicEvents();
    return reply.code(200).send({ events });
  });

  app.get('/api/events/:eventId', async (request, reply) => {
    const { eventId } = request.params as { eventId: string };
    try {
      const event = await getPublicEvent(eventId);
      return reply.code(200).send({ event });
    } catch (err) {
      return handleDomainError(err, reply);
    }
  });

  app.get(
    '/api/organizer/events',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      const events = await listOrganizerEvents(request.authUser!.id);
      return reply.code(200).send({ events });
    }
  );

  app.post(
    '/api/organizer/events',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      const parsed = eventBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(422).send({ error: 'invalid_request' });
      }
      try {
        const event = await createEvent(request.authUser!.id, parsed.data);
        return reply.code(201).send({ event });
      } catch (err) {
        return handleDomainError(err, reply);
      }
    }
  );

  app.get(
    '/api/organizer/events/:eventId',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      const { eventId } = request.params as { eventId: string };
      try {
        const event = await getOrganizerEvent(request.authUser!.id, eventId);
        return reply.code(200).send({ event });
      } catch (err) {
        return handleDomainError(err, reply);
      }
    }
  );

  app.put(
    '/api/organizer/events/:eventId',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      const { eventId } = request.params as { eventId: string };
      const parsed = eventBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(422).send({ error: 'invalid_request' });
      }
      try {
        const event = await updateEvent(
          request.authUser!.id,
          eventId,
          parsed.data
        );
        return reply.code(200).send({ event });
      } catch (err) {
        return handleDomainError(err, reply);
      }
    }
  );

  app.post(
    '/api/organizer/events/:eventId/publish',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      const { eventId } = request.params as { eventId: string };
      try {
        const event = await publishEvent(request.authUser!.id, eventId);
        return reply.code(200).send({ event });
      } catch (err) {
        return handleDomainError(err, reply);
      }
    }
  );
}
