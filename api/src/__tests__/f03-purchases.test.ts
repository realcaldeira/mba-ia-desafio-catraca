import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { config } from '../config.js';
import { pool } from '../db/pool.js';
import { GatewayWorker } from '../services/gateway.worker.js';
import { resetDatabase } from './helpers/db.js';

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

async function createAndPublishEvent(
  app: ReturnType<typeof buildApp>,
  organizerCookie: string,
  overrides: Partial<{
    name: string;
    startsAt: string;
    location: string;
    capacity: number;
    priceCents: number;
  }> = {}
): Promise<string> {
  const createRes = await app.inject({
    method: 'POST',
    url: '/api/organizer/events',
    cookies: { catraca_token: organizerCookie },
    payload: {
      name: overrides.name ?? 'Noite de Samba',
      startsAt: overrides.startsAt ?? futureIso(15),
      location: overrides.location ?? 'Boteco Central',
      capacity: overrides.capacity ?? 5,
      priceCents: overrides.priceCents ?? 10000
    }
  });
  expect(createRes.statusCode).toBe(201);
  const eventId = createRes.json().event.id as string;

  const publishRes = await app.inject({
    method: 'POST',
    url: `/api/organizer/events/${eventId}/publish`,
    cookies: { catraca_token: organizerCookie }
  });
  expect(publishRes.statusCode).toBe(200);
  return eventId;
}

async function getJobTiming(ticketId: string): Promise<{
  decision: string;
  delayMs: number;
  processedAt: Date | null;
}> {
  const res = await pool.query<{
    decision: string;
    delay_ms: number;
    processed_at: Date | null;
  }>(
    `
    SELECT
      decision,
      EXTRACT(EPOCH FROM (process_at - created_at)) * 1000 AS delay_ms,
      processed_at
    FROM payment_jobs
    WHERE ticket_id = $1
    `,
    [ticketId]
  );
  const row = res.rows[0];
  return {
    decision: row.decision,
    delayMs: Number(row.delay_ms),
    processedAt: row.processed_at
  };
}

async function expireJobNow(ticketId: string): Promise<void> {
  await pool.query(
    `UPDATE payment_jobs SET process_at = NOW() - INTERVAL '1 second' WHERE ticket_id = $1`,
    [ticketId]
  );
}

describe('F03 - Compras, Gateway Simulado e Concorrencia', () => {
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

  it('compra na vitrine exige auth, nasce pending, ocupa vaga e aparece em Meus ingressos (R06, R09)', async () => {
    const orgCookie = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const partCookie = await loginAs(
      app,
      'participante@catraca.local',
      'SenhaPart123!'
    );

    const draftRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      cookies: { catraca_token: orgCookie },
      payload: {
        name: 'Evento Rascunho',
        startsAt: futureIso(10),
        location: 'Sala 1',
        capacity: 5,
        priceCents: 5000
      }
    });
    const draftId = draftRes.json().event.id as string;

    const unauthPurchase = await app.inject({
      method: 'POST',
      url: `/api/events/${draftId}/purchases`,
      payload: { cardNumber: '4000000000000001' }
    });
    expect(unauthPurchase.statusCode).toBe(401);

    const invalidCard = await app.inject({
      method: 'POST',
      url: `/api/events/${draftId}/purchases`,
      cookies: { catraca_token: partCookie },
      payload: { cardNumber: '1234' }
    });
    expect(invalidCard.statusCode).toBe(422);
    expect(invalidCard.json()).toEqual({ error: 'invalid_request' });

    const draftPurchase = await app.inject({
      method: 'POST',
      url: `/api/events/${draftId}/purchases`,
      cookies: { catraca_token: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(draftPurchase.statusCode).toBe(404);
    expect(draftPurchase.json()).toEqual({ error: 'event_not_available' });

    const eventId = await createAndPublishEvent(app, orgCookie, {
      name: 'Workshop Node',
      capacity: 2,
      priceCents: 10000
    });

    const purchaseRes = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      cookies: { catraca_token: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(purchaseRes.statusCode).toBe(202);
    const purchased = purchaseRes.json();
    expect(purchased.status).toBe('pending');
    expect(purchased.ticketId).toMatch(/^tkt_/);
    expect(purchased.code).toMatch(/^[A-Z2-9]{8}$/);

    const detailRes = await app.inject({
      method: 'GET',
      url: `/api/events/${eventId}`
    });
    expect(detailRes.statusCode).toBe(200);
    expect(detailRes.json().event.availableSeats).toBe(1);

    const myTicketsRes = await app.inject({
      method: 'GET',
      url: '/api/my-tickets',
      cookies: { catraca_token: partCookie }
    });
    expect(myTicketsRes.statusCode).toBe(200);
    const tickets = myTicketsRes.json().tickets;
    expect(tickets).toHaveLength(1);
    expect(tickets[0]).toMatchObject({
      ticketId: purchased.ticketId,
      code: purchased.code,
      status: 'pending',
      priceCents: 10000,
      event: {
        id: eventId,
        name: 'Workshop Node'
      }
    });

    // Outro usuario nao ve ingressos do participante
    const otherTicketsRes = await app.inject({
      method: 'GET',
      url: '/api/my-tickets',
      cookies: { catraca_token: orgCookie }
    });
    expect(otherTicketsRes.statusCode).toBe(200);
    expect(otherTicketsRes.json().tickets).toHaveLength(0);
  });

  it('regras do gateway 0001/0002/0003/0004/outros e liberacao de vaga na recusa (R08)', async () => {
    const orgCookie = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const partCookie = await loginAs(
      app,
      'participante@catraca.local',
      'SenhaPart123!'
    );

    const eventId = await createAndPublishEvent(app, orgCookie, {
      name: 'Show Gateway',
      capacity: 1,
      priceCents: 8000
    });

    const worker = new GatewayWorker();

    // 0002 -> recusa rapida e libera vaga
    const p0002 = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      cookies: { catraca_token: partCookie },
      payload: { cardNumber: '4000000000000002' }
    });
    expect(p0002.statusCode).toBe(202);
    const id0002 = p0002.json().ticketId as string;

    const timing0002 = await getJobTiming(id0002);
    expect(timing0002.decision).toBe('declined');
    expect(timing0002.delayMs).toBeGreaterThanOrEqual(config.gatewayFastMinMs - 50);
    expect(timing0002.delayMs).toBeLessThanOrEqual(config.gatewayFastMaxMs + 50);

    // Enquanto pending, evento lotado
    const soldOutWhilePending = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      cookies: { catraca_token: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(soldOutWhilePending.statusCode).toBe(409);
    expect(soldOutWhilePending.json()).toEqual({ error: 'sold_out' });

    await expireJobNow(id0002);
    const processed2 = await worker.processDueJobsOnce();
    expect(processed2).toBe(1);

    const afterDeclineDetail = await app.inject({
      method: 'GET',
      url: `/api/events/${eventId}`
    });
    expect(afterDeclineDetail.json().event.availableSeats).toBe(1);

    // 0004 -> recusa lenta e libera vaga
    const p0004 = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      cookies: { catraca_token: partCookie },
      payload: { cardNumber: '4000000000000004' }
    });
    expect(p0004.statusCode).toBe(202);
    const id0004 = p0004.json().ticketId as string;

    const timing0004 = await getJobTiming(id0004);
    expect(timing0004.decision).toBe('declined');
    expect(timing0004.delayMs).toBeGreaterThanOrEqual(config.gatewaySlowMinMs - 50);
    expect(timing0004.delayMs).toBeLessThanOrEqual(config.gatewaySlowMaxMs + 50);

    // Antes do vencimento, worker nao processa
    expect(await worker.processDueJobsOnce()).toBe(0);

    await expireJobNow(id0004);
    expect(await worker.processDueJobsOnce()).toBe(1);

    // Outro final 9999 -> recusa rapida e libera vaga
    const pOther = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      cookies: { catraca_token: partCookie },
      payload: { cardNumber: '4000000000009999' }
    });
    expect(pOther.statusCode).toBe(202);
    const idOther = pOther.json().ticketId as string;
    const timingOther = await getJobTiming(idOther);
    expect(timingOther.decision).toBe('declined');
    expect(timingOther.delayMs).toBeGreaterThanOrEqual(config.gatewayFastMinMs - 50);
    expect(timingOther.delayMs).toBeLessThanOrEqual(config.gatewayFastMaxMs + 50);
    await expireJobNow(idOther);
    expect(await worker.processDueJobsOnce()).toBe(1);

    // 0003 -> aprova lento
    const p0003 = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      cookies: { catraca_token: partCookie },
      payload: { cardNumber: '4000000000000003' }
    });
    expect(p0003.statusCode).toBe(202);
    const id0003 = p0003.json().ticketId as string;
    const timing0003 = await getJobTiming(id0003);
    expect(timing0003.decision).toBe('confirmed');
    expect(timing0003.delayMs).toBeGreaterThanOrEqual(config.gatewaySlowMinMs - 50);
    expect(timing0003.delayMs).toBeLessThanOrEqual(config.gatewaySlowMaxMs + 50);
    await expireJobNow(id0003);
    expect(await worker.processDueJobsOnce()).toBe(1);

    // Novo evento para testar 0001 com worker em polling real (start/stop)
    const eventId2 = await createAndPublishEvent(app, orgCookie, {
      name: 'Show Rapido',
      capacity: 1,
      priceCents: 9000
    });
    const p0001 = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId2}/purchases`,
      cookies: { catraca_token: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(p0001.statusCode).toBe(202);
    const id0001 = p0001.json().ticketId as string;
    const timing0001 = await getJobTiming(id0001);
    expect(timing0001.decision).toBe('confirmed');
    expect(timing0001.delayMs).toBeGreaterThanOrEqual(config.gatewayFastMinMs - 50);
    expect(timing0001.delayMs).toBeLessThanOrEqual(config.gatewayFastMaxMs + 50);

    await expireJobNow(id0001);
    worker.start();
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      const check = await pool.query<{ status: string }>(
        'SELECT status FROM tickets WHERE id = $1',
        [id0001]
      );
      if (check.rows[0]?.status !== 'pending') {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    await worker.stop();

    const myTicketsRes = await app.inject({
      method: 'GET',
      url: '/api/my-tickets',
      cookies: { catraca_token: partCookie }
    });
    const statusById = new Map<string, string>(
      myTicketsRes.json().tickets.map((t: { ticketId: string; status: string }) => [
        t.ticketId,
        t.status
      ])
    );
    expect(statusById.get(id0002)).toBe('declined');
    expect(statusById.get(id0004)).toBe('declined');
    expect(statusById.get(idOther)).toBe('declined');
    expect(statusById.get(id0003)).toBe('confirmed');
    expect(statusById.get(id0001)).toBe('confirmed');
  });

  it('preserva snapshot de preco e bloqueia reducao de lotacao abaixo de ocupadas (R03, CF-03)', async () => {
    const orgCookie = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const partCookie = await loginAs(
      app,
      'participante@catraca.local',
      'SenhaPart123!'
    );

    const eventId = await createAndPublishEvent(app, orgCookie, {
      name: 'Meetup Arquitetura',
      capacity: 2,
      priceCents: 10000
    });

    const t1 = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      cookies: { catraca_token: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    const t2 = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      cookies: { catraca_token: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(t1.statusCode).toBe(202);
    expect(t2.statusCode).toBe(202);

    // Tentativa de reduzir lotacao para 1 (abaixo de 2 ocupadas) deve falhar com 422
    const reduceRes = await app.inject({
      method: 'PUT',
      url: `/api/organizer/events/${eventId}`,
      cookies: { catraca_token: orgCookie },
      payload: {
        name: 'Meetup Arquitetura',
        startsAt: futureIso(20),
        location: 'Boteco Central',
        capacity: 1,
        priceCents: 10000
      }
    });
    expect(reduceRes.statusCode).toBe(422);
    expect(reduceRes.json()).toEqual({ error: 'capacity_below_occupied' });

    // Aumentar lotacao para 3 e alterar preco para R$ 150,00
    const increaseRes = await app.inject({
      method: 'PUT',
      url: `/api/organizer/events/${eventId}`,
      cookies: { catraca_token: orgCookie },
      payload: {
        name: 'Meetup Arquitetura',
        startsAt: futureIso(20),
        location: 'Boteco Central',
        capacity: 3,
        priceCents: 15000
      }
    });
    expect(increaseRes.statusCode).toBe(200);
    expect(increaseRes.json().event.occupiedSeats).toBe(2);
    expect(increaseRes.json().event.availableSeats).toBe(1);

    const t3 = await app.inject({
      method: 'POST',
      url: `/api/events/${eventId}/purchases`,
      cookies: { catraca_token: partCookie },
      payload: { cardNumber: '4000000000000001' }
    });
    expect(t3.statusCode).toBe(202);

    const myTicketsRes = await app.inject({
      method: 'GET',
      url: '/api/my-tickets',
      cookies: { catraca_token: partCookie }
    });
    const priceById = new Map<string, number>(
      myTicketsRes
        .json()
        .tickets.map((t: { ticketId: string; priceCents: number }) => [
          t.ticketId,
          t.priceCents
        ])
    );
    expect(priceById.get(t1.json().ticketId)).toBe(10000);
    expect(priceById.get(t2.json().ticketId)).toBe(10000);
    expect(priceById.get(t3.json().ticketId)).toBe(15000);
  });

  it('rajada de 30 compras simultaneas em lotacao 5 aprova exatamente 5 e rejeita 25 com 409 (R07)', async () => {
    const orgCookie = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const partCookie = await loginAs(
      app,
      'participante@catraca.local',
      'SenhaPart123!'
    );

    const eventId = await createAndPublishEvent(app, orgCookie, {
      name: 'Show Concorrente',
      capacity: 5,
      priceCents: 12000
    });

    const requests = Array.from({ length: 30 }, () =>
      app.inject({
        method: 'POST',
        url: `/api/events/${eventId}/purchases`,
        cookies: { catraca_token: partCookie },
        payload: { cardNumber: '4000000000000001' }
      })
    );

    const responses = await Promise.all(requests);
    const accepted = responses.filter((r) => r.statusCode === 202);
    const soldOut = responses.filter((r) => r.statusCode === 409);

    expect(accepted).toHaveLength(5);
    expect(soldOut).toHaveLength(25);
    for (const r of soldOut) {
      expect(r.json()).toEqual({ error: 'sold_out' });
    }

    const uniqueCodes = new Set(accepted.map((r) => r.json().code));
    expect(uniqueCodes.size).toBe(5);

    const countRes = await pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM tickets WHERE event_id = $1 AND status IN ('pending', 'confirmed')`,
      [eventId]
    );
    expect(countRes.rows[0].total).toBe(5);

    const detailRes = await app.inject({
      method: 'GET',
      url: `/api/events/${eventId}`
    });
    expect(detailRes.json().event.availableSeats).toBe(0);
  });
});
