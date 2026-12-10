import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { config } from '../config.js';
import { pool } from '../db/pool.js';
import { GatewayWorker } from '../services/gateway.worker.js';
import { resetDatabase } from './helpers/db.js';

type App = ReturnType<typeof buildApp>;

interface CreatedTicket {
  ticketId: string;
  code: string;
}

async function loginAs(app: App, email: string, password: string): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email, password }
  });
  return res.cookies.find((c) => c.name === 'catraca_token')!.value;
}

function futureIso(daysAhead = 25): string {
  return new Date(Date.now() + daysAhead * 86400_000).toISOString();
}

async function createEvent(
  app: App,
  cookie: string,
  data: { name: string; capacity: number; priceCents: number }
): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/organizer/events',
    cookies: { catraca_token: cookie },
    payload: {
      name: data.name,
      startsAt: futureIso(),
      location: 'Galpão 3',
      capacity: data.capacity,
      priceCents: data.priceCents
    }
  });
  expect(res.statusCode).toBe(201);
  return res.json().event.id as string;
}

async function publish(app: App, cookie: string, eventId: string) {
  return app.inject({
    method: 'POST',
    url: `/api/organizer/events/${eventId}/publish`,
    cookies: { catraca_token: cookie }
  });
}

async function cancel(app: App, cookie: string | null, eventId: string) {
  return app.inject({
    method: 'POST',
    url: `/api/organizer/events/${eventId}/cancel`,
    ...(cookie ? { cookies: { catraca_token: cookie } } : {})
  });
}

async function buyOnPartnerApi(app: App, eventId: string, cardNumber: string, email: string) {
  return app.inject({
    method: 'POST',
    url: `/api/partner/events/${eventId}/purchases`,
    headers: { 'x-api-key': config.partnerApiKey },
    payload: { buyerEmail: email, cardNumber }
  });
}

async function buyOnShowcase(app: App, cookie: string, eventId: string, cardNumber: string) {
  return app.inject({
    method: 'POST',
    url: `/api/events/${eventId}/purchases`,
    cookies: { catraca_token: cookie },
    payload: { cardNumber }
  });
}

async function partnerTicketStatus(app: App, ticketId: string): Promise<string> {
  const res = await app.inject({
    method: 'GET',
    url: `/api/partner/tickets/${ticketId}`,
    headers: { 'x-api-key': config.partnerApiKey }
  });
  expect(res.statusCode).toBe(200);
  return res.json().status as string;
}

async function processTicketJobNow(worker: GatewayWorker, ticketId: string): Promise<void> {
  await pool.query(
    `UPDATE payment_jobs SET process_at = NOW() - INTERVAL '1 second' WHERE ticket_id = $1`,
    [ticketId]
  );
  await worker.processDueJobsOnce();
}

describe('F06 - Cancelamento de eventos', () => {
  const app = buildApp();
  const worker = new GatewayWorker();

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('F06-C1/C2/C3: cancela E3, estorna confirmados, cancela pendentes e ignora a resposta tardia do gateway', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const eventId = await createEvent(app, cookieA, {
      name: 'Festival E3',
      capacity: 5,
      priceCents: 5000
    });
    expect((await publish(app, cookieA, eventId)).statusCode).toBe(200);

    const buyT5 = await buyOnPartnerApi(app, eventId, '4000000000000003', 't5@test.local');
    expect(buyT5.statusCode).toBe(202);
    const t5 = buyT5.json() as CreatedTicket;

    const buyT6 = await buyOnPartnerApi(app, eventId, '4000000000000001', 't6@test.local');
    expect(buyT6.statusCode).toBe(202);
    const t6 = buyT6.json() as CreatedTicket;

    await processTicketJobNow(worker, t6.ticketId);
    expect(await partnerTicketStatus(app, t6.ticketId)).toBe('confirmed');
    expect(await partnerTicketStatus(app, t5.ticketId)).toBe('pending');

    const startedAt = Date.now();
    const cancelRes = await cancel(app, cookieA, eventId);
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().event.status).toBe('cancelled');
    expect(cancelRes.json().event.availableSeats).toBe(0);

    expect(await partnerTicketStatus(app, t6.ticketId)).toBe('refunded');
    expect(await partnerTicketStatus(app, t5.ticketId)).toBe('cancelled');
    expect(Date.now() - startedAt).toBeLessThan(10_000);

    const pendingJob = await pool.query(
      'SELECT processed_at FROM payment_jobs WHERE ticket_id = $1',
      [t5.ticketId]
    );
    expect(pendingJob.rows[0].processed_at).toBeNull();

    await processTicketJobNow(worker, t5.ticketId);
    const processedJob = await pool.query(
      'SELECT processed_at FROM payment_jobs WHERE ticket_id = $1',
      [t5.ticketId]
    );
    expect(processedJob.rows[0].processed_at).not.toBeNull();
    expect(await partnerTicketStatus(app, t5.ticketId)).toBe('cancelled');
    expect(await partnerTicketStatus(app, t6.ticketId)).toBe('refunded');

    const showcase = await app.inject({ method: 'GET', url: '/api/events' });
    expect(showcase.json().events.map((e: { id: string }) => e.id)).not.toContain(eventId);

    const showcaseDetail = await app.inject({ method: 'GET', url: `/api/events/${eventId}` });
    expect(showcaseDetail.statusCode).toBe(404);

    const partnerList = await app.inject({
      method: 'GET',
      url: '/api/partner/events',
      headers: { 'x-api-key': config.partnerApiKey }
    });
    expect(partnerList.statusCode).toBe(200);
    expect(partnerList.json().map((e: { id: string }) => e.id)).not.toContain(eventId);

    const partnerPurchase = await buyOnPartnerApi(
      app,
      eventId,
      '4000000000000001',
      'tarde@test.local'
    );
    expect(partnerPurchase.statusCode).toBe(404);
    expect(partnerPurchase.json()).toEqual({ error: 'event_not_available' });

    const editRes = await app.inject({
      method: 'PUT',
      url: `/api/organizer/events/${eventId}`,
      cookies: { catraca_token: cookieA },
      payload: {
        name: 'Tentativa de edição',
        startsAt: futureIso(30),
        location: 'Outro lugar',
        capacity: 10,
        priceCents: 6000
      }
    });
    expect(editRes.statusCode).toBe(409);
    expect(editRes.json()).toEqual({ error: 'event_cancelled' });

    const republishRes = await publish(app, cookieA, eventId);
    expect(republishRes.statusCode).toBe(409);
    expect(republishRes.json()).toEqual({ error: 'event_cancelled' });

    const recancelRes = await cancel(app, cookieA, eventId);
    expect(recancelRes.statusCode).toBe(409);
    expect(recancelRes.json()).toEqual({ error: 'event_cannot_be_cancelled' });

    const organizerView = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventId}`,
      cookies: { catraca_token: cookieA }
    });
    expect(organizerView.json().event).toMatchObject({
      status: 'cancelled',
      availableSeats: 0,
      name: 'Festival E3',
      capacity: 5,
      priceCents: 5000
    });

    for (const code of [t6.code, t5.code]) {
      const checkin = await app.inject({
        method: 'POST',
        url: `/api/organizer/events/${eventId}/checkin`,
        cookies: { catraca_token: cookieA },
        payload: { code }
      });
      expect(checkin.statusCode).toBe(200);
      expect(checkin.json()).toEqual({ allowed: false, message: 'Evento cancelado' });
    }

    const invalidCheckin = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventId}/checkin`,
      cookies: { catraca_token: cookieA },
      payload: { code: 'ZZZZZZZZ' }
    });
    expect(invalidCheckin.json()).toEqual({
      allowed: false,
      message: 'Ingresso inválido para este evento'
    });

    const dashRes = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventId}/dashboard`,
      cookies: { catraca_token: cookieA }
    });
    expect(dashRes.statusCode).toBe(200);
    expect(dashRes.json()).toEqual({
      confirmed: 0,
      pending: 0,
      checkIns: 0,
      availableSeats: 0,
      revenueCents: 0,
      refunded: 1
    });
  });

  it('ingressos da vitrine viram refunded e cancelled, aparecem em Meus ingressos e a vitrine recusa nova compra', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const cookiePart = await loginAs(app, 'participante@catraca.local', 'SenhaPart123!');
    const eventId = await createEvent(app, cookieA, {
      name: 'Show Vitrine',
      capacity: 3,
      priceCents: 4000
    });
    await publish(app, cookieA, eventId);

    const confirmedBuy = await buyOnShowcase(app, cookiePart, eventId, '4000000000000001');
    expect(confirmedBuy.statusCode).toBe(202);
    const confirmedTicket = confirmedBuy.json() as CreatedTicket;
    await processTicketJobNow(worker, confirmedTicket.ticketId);

    const slowBuy = await buyOnShowcase(app, cookiePart, eventId, '4000000000000003');
    expect(slowBuy.statusCode).toBe(202);
    const slowTicket = slowBuy.json() as CreatedTicket;

    const checkedIn = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventId}/checkin`,
      cookies: { catraca_token: cookieA },
      payload: { code: confirmedTicket.code }
    });
    expect(checkedIn.json().message).toBe('Entrada liberada');

    expect((await cancel(app, cookieA, eventId)).statusCode).toBe(200);
    await processTicketJobNow(worker, slowTicket.ticketId);

    const myTickets = await app.inject({
      method: 'GET',
      url: '/api/my-tickets',
      cookies: { catraca_token: cookiePart }
    });
    const byId = new Map(
      (myTickets.json().tickets as Array<{ ticketId: string; status: string; event: { status: string } }>).map(
        (t) => [t.ticketId, t]
      )
    );
    expect(byId.get(confirmedTicket.ticketId)?.status).toBe('refunded');
    expect(byId.get(slowTicket.ticketId)?.status).toBe('cancelled');
    expect(byId.get(slowTicket.ticketId)?.event.status).toBe('cancelled');

    expect(await partnerTicketStatus(app, confirmedTicket.ticketId)).toBe('refunded');

    const newBuy = await buyOnShowcase(app, cookiePart, eventId, '4000000000000001');
    expect(newBuy.statusCode).toBe(404);
    expect(newBuy.json()).toEqual({ error: 'event_not_available' });

    const dashRes = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventId}/dashboard`,
      cookies: { catraca_token: cookieA }
    });
    expect(dashRes.json()).toEqual({
      confirmed: 0,
      pending: 0,
      checkIns: 0,
      availableSeats: 0,
      revenueCents: 0,
      refunded: 1
    });
  });

  it('cancelamento concorrente com compras e com o worker não deixa ingresso pendente ou confirmado', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const eventId = await createEvent(app, cookieA, {
      name: 'Evento Corrida',
      capacity: 50,
      priceCents: 1000
    });
    await publish(app, cookieA, eventId);

    const early = await buyOnPartnerApi(app, eventId, '4000000000000001', 'cedo@test.local');
    const earlyTicket = early.json() as CreatedTicket;
    await pool.query(
      `UPDATE payment_jobs SET process_at = NOW() - INTERVAL '1 second' WHERE ticket_id = $1`,
      [earlyTicket.ticketId]
    );

    const purchases = Array.from({ length: 20 }, (_, i) =>
      buyOnPartnerApi(app, eventId, '4000000000000001', `corrida${i}@test.local`)
    );
    const cancelPromise = cancel(app, cookieA, eventId);
    const workerPromise = worker.processDueJobsOnce();
    const purchaseResults = await Promise.all(purchases);
    const cancelRes = await cancelPromise;
    await workerPromise;
    expect(cancelRes.statusCode).toBe(200);
    for (const res of purchaseResults) {
      expect([202, 404]).toContain(res.statusCode);
    }

    await pool.query(
      `UPDATE payment_jobs SET process_at = NOW() - INTERVAL '1 second' WHERE processed_at IS NULL`
    );
    await worker.processDueJobsOnce();

    const statusRes = await pool.query<{ status: string; total: number }>(
      `SELECT status, COUNT(*)::int AS total FROM tickets WHERE event_id = $1 GROUP BY status`,
      [eventId]
    );
    const statuses = statusRes.rows.map((r) => r.status);
    expect(statuses).not.toContain('pending');
    expect(statuses).not.toContain('confirmed');
    expect(['refunded', 'cancelled']).toContain(
      await partnerTicketStatus(app, earlyTicket.ticketId)
    );
  });

  it('rejeita cancelar rascunho e respeita autenticação e isolamento entre organizadores', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const cookieB = await loginAs(app, 'org-b@catraca.local', 'SenhaOrgB123!');
    const cookiePart = await loginAs(app, 'participante@catraca.local', 'SenhaPart123!');
    const eventId = await createEvent(app, cookieA, {
      name: 'Evento Rascunho',
      capacity: 5,
      priceCents: 5000
    });

    const cancelDraft = await cancel(app, cookieA, eventId);
    expect(cancelDraft.statusCode).toBe(409);
    expect(cancelDraft.json()).toEqual({ error: 'event_cannot_be_cancelled' });

    await publish(app, cookieA, eventId);

    expect((await cancel(app, null, eventId)).statusCode).toBe(401);
    expect((await cancel(app, cookiePart, eventId)).statusCode).toBe(403);

    const byB = await cancel(app, cookieB, eventId);
    expect(byB.statusCode).toBe(403);
    expect(byB.json()).toEqual({ error: 'forbidden' });

    const missing = await cancel(app, cookieA, 'evt_nao_existe');
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: 'event_not_found' });

    const stillPublished = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventId}`,
      cookies: { catraca_token: cookieA }
    });
    expect(stillPublished.json().event.status).toBe('published');
  });
});
