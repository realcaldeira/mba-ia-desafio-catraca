import cookie from '@fastify/cookie';
import Fastify, { FastifyInstance } from 'fastify';
import { requireOrganizer, requirePartnerApiKey } from './auth/middlewares.js';
import { pool } from './db/pool.js';
import { authRoutes } from './routes/auth.routes.js';
import { cancelRoutes } from './routes/cancel.routes.js';
import { checkinDashboardRoutes } from './routes/checkin-dashboard.routes.js';
import { eventsRoutes } from './routes/events.routes.js';
import { partnerRoutes } from './routes/partner.routes.js';
import { purchasesRoutes } from './routes/purchases.routes.js';

export function buildApp(): FastifyInstance {
  const app = Fastify({ logger: false });

  app.register(cookie);

  app.get('/health', async (_request, reply) => {
    await pool.query('SELECT 1');
    return reply.code(200).send({ status: 'ok' });
  });

  app.register(authRoutes);
  app.register(eventsRoutes);
  app.register(purchasesRoutes);
  app.register(checkinDashboardRoutes);
  app.register(partnerRoutes);
  app.register(cancelRoutes);

  app.get('/api/organizer/ping', { preHandler: requireOrganizer }, async (request) => {
    return { ok: true, organizerId: request.authUser?.id };
  });

  app.get('/api/partner/ping', { preHandler: requirePartnerApiKey }, async () => {
    return { ok: true };
  });

  return app;
}
