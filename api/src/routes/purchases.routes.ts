import { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { requireAuth } from '../auth/middlewares.js';
import { DomainError } from '../services/event.service.js';
import { listUserTickets, purchaseTicket } from '../services/purchase.service.js';

const purchaseBodySchema = z.object({
  cardNumber: z.string().regex(/^\d{16}$/)
});

function handleDomainError(err: unknown, reply: FastifyReply) {
  if (err instanceof DomainError) {
    return reply.code(err.statusCode).send({ error: err.code });
  }
  throw err;
}

export async function purchasesRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/api/events/:eventId/purchases',
    { preHandler: requireAuth },
    async (request, reply) => {
      const { eventId } = request.params as { eventId: string };
      const parsed = purchaseBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(422).send({ error: 'invalid_request' });
      }

      try {
        const result = await purchaseTicket({
          eventId,
          buyerEmail: request.authUser!.email,
          cardNumber: parsed.data.cardNumber,
          userId: request.authUser!.id
        });
        return reply.code(202).send(result);
      } catch (err) {
        return handleDomainError(err, reply);
      }
    }
  );

  app.get(
    '/api/my-tickets',
    { preHandler: requireAuth },
    async (request, reply) => {
      const tickets = await listUserTickets(request.authUser!.id);
      return reply.code(200).send({ tickets });
    }
  );
}
