import { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { requireOrganizer } from '../auth/middlewares.js';
import { checkInTicket } from '../services/checkin.service.js';
import { getEventDashboard } from '../services/dashboard.service.js';
import { DomainError } from '../services/event.service.js';

const checkInBodySchema = z.object({
  code: z.string().max(64)
});

function handleDomainError(err: unknown, reply: FastifyReply) {
  if (err instanceof DomainError) {
    return reply.code(err.statusCode).send({ error: err.code });
  }
  throw err;
}

export async function checkinDashboardRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/api/organizer/events/:eventId/dashboard',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      const { eventId } = request.params as { eventId: string };
      try {
        const dashboard = await getEventDashboard(request.authUser!.id, eventId);
        return reply.code(200).send(dashboard);
      } catch (err) {
        return handleDomainError(err, reply);
      }
    }
  );

  app.post(
    '/api/organizer/events/:eventId/checkin',
    { preHandler: requireOrganizer },
    async (request, reply) => {
      const { eventId } = request.params as { eventId: string };
      const parsed = checkInBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(422).send({ error: 'invalid_request' });
      }
      try {
        const result = await checkInTicket(request.authUser!.id, eventId, parsed.data.code);
        return reply.code(200).send(result);
      } catch (err) {
        return handleDomainError(err, reply);
      }
    }
  );
}
