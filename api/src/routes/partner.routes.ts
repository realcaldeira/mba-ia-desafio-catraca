import { FastifyError, FastifyInstance } from 'fastify';
import { requirePartnerApiKey } from '../auth/middlewares.js';
import { pool } from '../db/pool.js';
import { DomainError, listPublicEvents } from '../services/event.service.js';
import { purchaseTicket } from '../services/purchase.service.js';

interface PartnerTicketRow {
  id: string;
  code: string;
  event_id: string;
  status: string;
  checked_in: boolean;
}

interface PartnerPurchaseBody {
  buyerEmail?: unknown;
  cardNumber?: unknown;
}

function isBodyError(error: FastifyError): boolean {
  return (
    error instanceof SyntaxError ||
    Boolean(error.validation) ||
    (typeof error.code === 'string' && error.code.startsWith('FST_ERR_CTP_')) ||
    error.statusCode === 400
  );
}

export async function partnerRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', requirePartnerApiKey);

  app.setErrorHandler((error: FastifyError, _request, reply) => {
    if (error instanceof DomainError) {
      return reply.code(error.statusCode).send({ error: error.code });
    }
    if (isBodyError(error)) {
      return reply.code(422).send({ error: 'invalid_request' });
    }
    throw error;
  });

  app.get('/api/partner/events', async (_request, reply) => {
    const events = await listPublicEvents();
    return reply.code(200).send(
      events.map((event) => ({
        id: event.id,
        name: event.name,
        startsAt: event.startsAt,
        priceCents: event.priceCents,
        availableSeats: event.availableSeats
      }))
    );
  });

  app.post('/api/partner/events/:eventId/purchases', async (request, reply) => {
    const { eventId } = request.params as { eventId: string };
    const body = request.body;
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return reply.code(422).send({ error: 'invalid_request' });
    }
    const { buyerEmail, cardNumber } = body as PartnerPurchaseBody;
    if (typeof buyerEmail !== 'string' || typeof cardNumber !== 'string') {
      return reply.code(422).send({ error: 'invalid_request' });
    }

    const result = await purchaseTicket({ eventId, buyerEmail, cardNumber });
    return reply.code(202).send({
      ticketId: result.ticketId,
      code: result.code,
      status: result.status
    });
  });

  app.get('/api/partner/tickets/:ticketId', async (request, reply) => {
    const { ticketId } = request.params as { ticketId: string };
    const res = await pool.query<PartnerTicketRow>(
      'SELECT id, code, event_id, status, checked_in FROM tickets WHERE id = $1',
      [ticketId]
    );
    const row = res.rows[0];
    if (!row) {
      return reply.code(404).send({ error: 'ticket_not_found' });
    }
    return reply.code(200).send({
      ticketId: row.id,
      code: row.code,
      eventId: row.event_id,
      status: row.status,
      checkedIn: row.checked_in
    });
  });
}
