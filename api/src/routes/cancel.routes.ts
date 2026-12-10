import { FastifyInstance, FastifyReply } from 'fastify';
import { requireOrganizer } from '../auth/middlewares.js';
import { cancelEvent } from '../services/cancel.service.js';
import { DomainError } from '../services/event.service.js';

function handleDomainError(err: unknown, reply: FastifyReply) {
  if (err instanceof DomainError) {
    return reply.code(err.statusCode).send({ error: err.code });
  }
  throw err;
}

export async function cancelRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/api/organizer/events/:eventId/cancel',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      const { eventId } = request.params as { eventId: string };
      try {
        const event = await cancelEvent(request.authUser!.id, eventId);
        return reply.code(200).send({ event });
      } catch (err) {
        return handleDomainError(err, reply);
      }
    }
  );
}
