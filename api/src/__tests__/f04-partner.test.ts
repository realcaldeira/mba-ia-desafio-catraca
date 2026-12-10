import { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { config } from '../config.js';
import { pool } from '../db/pool.js';
import { GatewayWorker } from '../services/gateway.worker.js';
import { resetDatabase } from './helpers/db.js';

const PARTNER_KEY = config.partnerApiKey;
const VALID_PURCHASE = {
  buyerEmail: 'parceiro@example.com',
  cardNumber: '4000000000000001'
};

async function loginAs(
  app: ReturnType<typeof buildApp>,
  email: string,
  password: string
): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email, password }
  });
  return res.cookies.find((c) => c.name === 'catraca_token')!.value;
}

function futureIso(daysAhead = 30): string {
  return new Date(Date.now() + daysAhead * 86400_000).toISOString();
}

async function createEvent(
  app: ReturnType<typeof buildApp>,
  cookie: string,
  input: {
    name: string;
    daysAhead?: number;
    capacity?: number;
    priceCents?: number;
    publish?: boolean;
  }
): Promise<string> {
  const createRes = await app.inject({
    method: 'POST',
    url: '/api/organizer/events',
    cookies: { catraca_token: cookie },
    payload: {
      name: input.name,
      startsAt: futureIso(input.daysAhead ?? 30),
      location: 'Local Parceiro',
      capacity: input.capacity ?? 10,
      priceCents: input.priceCents ?? 10000
    }
  });
  expect(createRes.statusCode).toBe(201);
  const eventId = createRes.json().event.id as string;

  if (input.publish) {
    const pubRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventId}/publish`,
      cookies: { catraca_token: cookie }
    });
    expect(pubRes.statusCode).toBe(200);
  }

  return eventId;
}

function partnerPurchase(
  app: ReturnType<typeof buildApp>,
  eventId: string,
  payload: unknown = VALID_PURCHASE
) {
  return app.inject({
    method: 'POST',
    url: `/api/partner/events/${eventId}/purchases`,
    headers: { 'x-api-key': PARTNER_KEY },
    payload: payload as Record<string, unknown>
  });
}

async function listPartnerEvents(
  app: ReturnType<typeof buildApp>
): Promise<Array<Record<string, unknown>>> {
  const res = await app.inject({
    method: 'GET',
    url: '/api/partner/events',
    headers: { 'x-api-key': PARTNER_KEY }
  });
  expect(res.statusCode).toBe(200);
  return res.json();
}

describe('F04 - API de Parceiros', () => {
  const app = buildApp();

  beforeAll(async () => {
    await resetDatabase();
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('responde 401 unauthorized sem chave e com chave invalida nas 3 rotas (F04-C1, CF-04)', async () => {
    const requests: Array<{
      method: 'GET' | 'POST';
      url: string;
      payload?: Record<string, unknown>;
    }> = [
      { method: 'GET', url: '/api/partner/events' },
      {
        method: 'POST',
        url: '/api/partner/events/evt_inexistente/purchases',
        payload: VALID_PURCHASE
      },
      { method: 'GET', url: '/api/partner/tickets/tkt_inexistente' }
    ];

    for (const req of requests) {
      const missing = await app.inject(req);
      expect(missing.statusCode).toBe(401);
      expect(missing.json()).toEqual({ error: 'unauthorized' });

      const invalid = await app.inject({
        ...req,
        headers: { 'x-api-key': 'invalida' }
      });
      expect(invalid.statusCode).toBe(401);
      expect(invalid.json()).toEqual({ error: 'unauthorized' });

      const empty = await app.inject({
        ...req,
        headers: { 'x-api-key': '' }
      });
      expect(empty.statusCode).toBe(401);
      expect(empty.json()).toEqual({ error: 'unauthorized' });
    }
  });

  it('verifica a chave antes de qualquer parse ou validacao do corpo (F04-C1)', async () => {
    const malformedBodies = [
      { 'content-type': 'application/json', payload: '{"buyerEmail":' },
      { 'content-type': 'application/json', payload: '' },
      { 'content-type': 'application/xml', payload: '<a/>' },
      { 'content-type': 'application/json', payload: '{"cardNumber":"123"}' }
    ];

    for (const body of malformedBodies) {
      for (const keyHeader of [{}, { 'x-api-key': 'invalida' }]) {
        const res = await app.inject({
          method: 'POST',
          url: '/api/partner/events/evt_inexistente/purchases',
          headers: { 'content-type': body['content-type'], ...keyHeader },
          payload: body.payload
        });
        expect(res.statusCode).toBe(401);
        expect(res.json()).toEqual({ error: 'unauthorized' });
      }
    }

    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const eventId = await createEvent(app, cookieA, {
      name: 'Evento Sem Chave',
      capacity: 5,
      publish: true
    });
    for (const keyHeader of [{}, { 'x-api-key': 'invalida' }]) {
      const res = await app.inject({
        method: 'POST',
        url: `/api/partner/events/${eventId}/purchases`,
        headers: keyHeader,
        payload: VALID_PURCHASE
      });
      expect(res.statusCode).toBe(401);
      expect(res.json()).toEqual({ error: 'unauthorized' });
    }

    const tickets = await pool.query<{ total: number }>(
      'SELECT COUNT(*)::int AS total FROM tickets'
    );
    expect(tickets.rows[0].total).toBe(0);
  });

  it('lista so publicados com o contrato fixo e mostra o rascunho apos publicar (F04-C2, R02, R05, CF-05)', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');

    const draftId = await createEvent(app, cookieA, {
      name: 'Evento Rascunho',
      daysAhead: 5,
      capacity: 2,
      priceCents: 10000
    });
    const laterId = await createEvent(app, cookieA, {
      name: 'Show Tardio',
      daysAhead: 20,
      capacity: 15,
      priceCents: 12000,
      publish: true
    });
    const soonerId = await createEvent(app, cookieA, {
      name: 'Show Proximo',
      daysAhead: 10,
      capacity: 8,
      priceCents: 8000,
      publish: true
    });

    const before = await listPartnerEvents(app);
    expect(before.map((e) => e.id)).toEqual([soonerId, laterId]);
    expect(before[0]).toEqual({
      id: soonerId,
      name: 'Show Proximo',
      startsAt: expect.any(String),
      priceCents: 8000,
      availableSeats: 8
    });
    expect(Object.keys(before[0]).sort()).toEqual(
      ['availableSeats', 'id', 'name', 'priceCents', 'startsAt'].sort()
    );

    const draftPurchase = await partnerPurchase(app, draftId);
    expect(draftPurchase.statusCode).toBe(404);
    expect(draftPurchase.json()).toEqual({ error: 'event_not_available' });

    const pubRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${draftId}/publish`,
      cookies: { catraca_token: cookieA }
    });
    expect(pubRes.statusCode).toBe(200);

    const after = await listPartnerEvents(app);
    expect(after.map((e) => e.id)).toEqual([draftId, soonerId, laterId]);
    expect(after[0]).toEqual({
      id: draftId,
      name: 'Evento Rascunho',
      startsAt: expect.any(String),
      priceCents: 10000,
      availableSeats: 2
    });
  });

  it('oculta evento cancelado da listagem e recusa compra com 404 event_not_available (R02, R11)', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const eventId = await createEvent(app, cookieA, {
      name: 'Evento Cancelado',
      capacity: 3,
      publish: true
    });

    await pool.query(`UPDATE events SET status = 'cancelled' WHERE id = $1`, [eventId]);

    const listed = await listPartnerEvents(app);
    expect(listed.map((e) => e.id)).not.toContain(eventId);

    const res = await partnerPurchase(app, eventId);
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'event_not_available' });
  });

  it('aplica a ordem 422 -> 404 -> 409 -> 202 na compra (F04-C3, R06, R07)', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const draftId = await createEvent(app, cookieA, {
      name: 'Rascunho Nao Compravel',
      capacity: 1
    });
    const publishedId = await createEvent(app, cookieA, {
      name: 'Lotacao 1',
      capacity: 1,
      priceCents: 9000,
      publish: true
    });

    const invalidBodies: unknown[] = [
      { buyerEmail: 'parceiro@example.com', cardNumber: '123' },
      { cardNumber: '4000000000000001' },
      { buyerEmail: 'parceiro@example.com' },
      { buyerEmail: 'invalido', cardNumber: '4000000000000001' },
      { buyerEmail: 'parceiro@example.com', cardNumber: '400000000000000A' },
      { buyerEmail: 'parceiro@example.com', cardNumber: '40000000000000011' },
      { buyerEmail: 'parceiro@example.com', cardNumber: 4000000000000001 },
      {}
    ];

    for (const target of ['evt_inexistente', draftId, publishedId]) {
      for (const body of invalidBodies) {
        const res = await partnerPurchase(app, target, body);
        expect(res.statusCode).toBe(422);
        expect(res.json()).toEqual({ error: 'invalid_request' });
      }

      const malformed = await app.inject({
        method: 'POST',
        url: `/api/partner/events/${target}/purchases`,
        headers: { 'x-api-key': PARTNER_KEY, 'content-type': 'application/json' },
        payload: '{"buyerEmail":'
      });
      expect(malformed.statusCode).toBe(422);
      expect(malformed.json()).toEqual({ error: 'invalid_request' });

      const noBody = await app.inject({
        method: 'POST',
        url: `/api/partner/events/${target}/purchases`,
        headers: { 'x-api-key': PARTNER_KEY }
      });
      expect(noBody.statusCode).toBe(422);
      expect(noBody.json()).toEqual({ error: 'invalid_request' });
    }

    for (const target of ['evt_inexistente', draftId]) {
      const res = await partnerPurchase(app, target);
      expect(res.statusCode).toBe(404);
      expect(res.json()).toEqual({ error: 'event_not_available' });
    }

    const ok = await partnerPurchase(app, publishedId);
    expect(ok.statusCode).toBe(202);
    const okBody = ok.json();
    expect(Object.keys(okBody).sort()).toEqual(['code', 'status', 'ticketId']);
    expect(okBody.ticketId).toMatch(/^tkt_/);
    expect(okBody.code).toMatch(/^[A-Z0-9]{8}$/);
    expect(okBody.status).toBe('pending');

    const soldOut = await partnerPurchase(app, publishedId, {
      buyerEmail: 'outro@example.com',
      cardNumber: '4000000000000001'
    });
    expect(soldOut.statusCode).toBe(409);
    expect(soldOut.json()).toEqual({ error: 'sold_out' });

    const ticketRow = await pool.query<{
      user_id: string | null;
      buyer_email: string;
      status: string;
      price_cents: number;
    }>('SELECT user_id, buyer_email, status, price_cents FROM tickets WHERE id = $1', [
      okBody.ticketId
    ]);
    expect(ticketRow.rows[0]).toEqual({
      user_id: null,
      buyer_email: 'parceiro@example.com',
      status: 'pending',
      price_cents: 9000
    });
  });

  it('pendente ocupa vaga e a recusa do gateway devolve a vaga na listagem (F04-C3, R05, R08)', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const eventId = await createEvent(app, cookieA, {
      name: 'Evento Recusa',
      capacity: 1,
      publish: true
    });

    const pending = await partnerPurchase(app, eventId, {
      buyerEmail: 'recusa@example.com',
      cardNumber: '4000000000000004'
    });
    expect(pending.statusCode).toBe(202);
    const ticketId = pending.json().ticketId as string;

    let listed = await listPartnerEvents(app);
    expect(listed.find((e) => e.id === eventId)?.availableSeats).toBe(0);

    const blocked = await partnerPurchase(app, eventId);
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json()).toEqual({ error: 'sold_out' });

    await pool.query(
      `UPDATE payment_jobs SET process_at = NOW() - INTERVAL '1 second' WHERE ticket_id = $1`,
      [ticketId]
    );
    const worker = new GatewayWorker();
    expect(await worker.processDueJobsOnce()).toBe(1);

    const ticket = await app.inject({
      method: 'GET',
      url: `/api/partner/tickets/${ticketId}`,
      headers: { 'x-api-key': PARTNER_KEY }
    });
    expect(ticket.json().status).toBe('declined');

    listed = await listPartnerEvents(app);
    expect(listed.find((e) => e.id === eventId)?.availableSeats).toBe(1);

    const retry = await partnerPurchase(app, eventId);
    expect(retry.statusCode).toBe(202);
  });

  it('consulta ingresso comprado pela vitrine e pela API e responde 404 ticket_not_found (F04-C3, R09, CF-06)', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const cookiePart = await loginAs(
      app,
      'participante@catraca.local',
      'SenhaPart123!'
    );

    const eventId = await createEvent(app, cookieA, {
      name: 'Evento Multi Canal',
      capacity: 5,
      publish: true
    });

    const vitrineRes = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      cookies: { catraca_token: cookiePart },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(vitrineRes.statusCode).toBe(202);
    const vitrineTicket = vitrineRes.json();

    const apiRes = await partnerPurchase(app, eventId, {
      buyerEmail: 'api@example.com',
      cardNumber: '4000000000000001'
    });
    expect(apiRes.statusCode).toBe(202);
    const apiTicket = apiRes.json();

    for (const ticket of [vitrineTicket, apiTicket]) {
      const res = await app.inject({
        method: 'GET',
        url: `/api/partner/tickets/${ticket.ticketId}`,
        headers: { 'x-api-key': PARTNER_KEY }
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        ticketId: ticket.ticketId,
        code: ticket.code,
        eventId,
        status: 'pending',
        checkedIn: false
      });
    }

    await pool.query(
      `UPDATE payment_jobs SET process_at = NOW() - INTERVAL '1 second' WHERE ticket_id = $1`,
      [apiTicket.ticketId]
    );
    const worker = new GatewayWorker();
    expect(await worker.processDueJobsOnce()).toBe(1);

    const confirmed = await app.inject({
      method: 'GET',
      url: `/api/partner/tickets/${apiTicket.ticketId}`,
      headers: { 'x-api-key': PARTNER_KEY }
    });
    expect(confirmed.json().status).toBe('confirmed');

    const listed = await listPartnerEvents(app);
    expect(listed.find((e) => e.id === eventId)?.availableSeats).toBe(3);

    const notFound = await app.inject({
      method: 'GET',
      url: '/api/partner/tickets/tkt_inexistente',
      headers: { 'x-api-key': PARTNER_KEY }
    });
    expect(notFound.statusCode).toBe(404);
    expect(notFound.json()).toEqual({ error: 'ticket_not_found' });
  });

  it('duas rodadas independentes de 30 compras HTTP simultaneas em lotacao 5 dao 5x202 e 25x409 (F04-C4, R07)', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    await app.listen({ port: 0, host: '127.0.0.1' });
    const { port } = app.server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    for (const round of [1, 2]) {
      const eventId = await createEvent(app, cookieA, {
        name: `Rajada Rodada ${round}`,
        capacity: 5,
        priceCents: 1000,
        publish: true
      });

      const responses = await Promise.all(
        Array.from({ length: 30 }, async (_, idx) => {
          const res = await fetch(`${baseUrl}/api/partner/events/${eventId}/purchases`, {
            method: 'POST',
            headers: {
              'X-Api-Key': PARTNER_KEY,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              buyerEmail: `carga${idx + 1}@example.com`,
              cardNumber: '4000000000000001'
            })
          });
          return { status: res.status, body: await res.json() };
        })
      );

      const accepted = responses.filter((r) => r.status === 202);
      const soldOut = responses.filter((r) => r.status === 409);
      expect(accepted).toHaveLength(5);
      expect(soldOut).toHaveLength(25);
      for (const r of soldOut) {
        expect(r.body).toEqual({ error: 'sold_out' });
      }
      expect(new Set(accepted.map((r) => r.body.code)).size).toBe(5);

      const occupied = await pool.query<{ total: number }>(
        `SELECT COUNT(*)::int AS total FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
        [eventId]
      );
      expect(occupied.rows[0].total).toBe(5);

      const listed = await listPartnerEvents(app);
      expect(listed.find((e) => e.id === eventId)?.availableSeats).toBe(0);
    }
  });
});
