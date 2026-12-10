import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { pool } from '../db/pool.js';
import { GatewayWorker } from '../services/gateway.worker.js';
import { generateId, generateTicketCode } from '../utils/ids.js';
import { resetDatabase } from './helpers/db.js';

type App = ReturnType<typeof buildApp>;
type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';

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

function futureIso(daysAhead = 20): string {
  return new Date(Date.now() + daysAhead * 86400_000).toISOString();
}

async function createAndPublishEvent(
  app: App,
  cookie: string,
  data: { name: string; capacity: number; priceCents: number }
): Promise<string> {
  const createRes = await app.inject({
    method: 'POST',
    url: '/api/organizer/events',
    cookies: { catraca_token: cookie },
    payload: {
      name: data.name,
      startsAt: futureIso(),
      location: 'Casa de Show',
      capacity: data.capacity,
      priceCents: data.priceCents
    }
  });
  expect(createRes.statusCode).toBe(201);
  const eventId = createRes.json().event.id as string;

  const pubRes = await app.inject({
    method: 'POST',
    url: `/api/organizer/events/${eventId}/publish`,
    cookies: { catraca_token: cookie }
  });
  expect(pubRes.statusCode).toBe(200);
  return eventId;
}

async function insertPartnerTicket(
  eventId: string,
  status: TicketStatus,
  buyerEmail = 'parceiro@test.local'
): Promise<CreatedTicket> {
  const ticketId = generateId('tkt');
  const code = generateTicketCode();
  await pool.query(
    `
    INSERT INTO tickets (id, event_id, user_id, buyer_email, code, status, price_cents)
    SELECT $1, id, NULL, $3, $4, $5, price_cents FROM events WHERE id = $2
    `,
    [ticketId, eventId, buyerEmail, code, status]
  );
  return { ticketId, code };
}

async function buyOnShowcase(
  app: App,
  participantCookie: string,
  eventId: string,
  cardNumber: string
): Promise<CreatedTicket> {
  const res = await app.inject({
    method: 'POST',
    url: `/api/events/${eventId}/purchases`,
    cookies: { catraca_token: participantCookie },
    payload: { cardNumber }
  });
  expect(res.statusCode).toBe(202);
  return res.json() as CreatedTicket;
}

async function processTicketJobNow(worker: GatewayWorker, ticketId: string): Promise<void> {
  await pool.query(
    `UPDATE payment_jobs SET process_at = NOW() - INTERVAL '1 second' WHERE ticket_id = $1`,
    [ticketId]
  );
  await worker.processDueJobsOnce();
}

async function setEventStatusInDb(eventId: string, status: string): Promise<void> {
  await pool.query('UPDATE events SET status = $2 WHERE id = $1', [eventId, status]);
}

async function checkIn(app: App, cookie: string, eventId: string, code: string) {
  return app.inject({
    method: 'POST',
    url: `/api/organizer/events/${eventId}/checkin`,
    cookies: { catraca_token: cookie },
    payload: { code }
  });
}

async function getDashboard(app: App, cookie: string, eventId: string) {
  return app.inject({
    method: 'GET',
    url: `/api/organizer/events/${eventId}/dashboard`,
    cookies: { catraca_token: cookie }
  });
}

async function isCheckedIn(ticketId: string): Promise<boolean> {
  const res = await pool.query<{ checked_in: boolean }>(
    'SELECT checked_in FROM tickets WHERE id = $1',
    [ticketId]
  );
  return res.rows[0].checked_in;
}

describe.skip('F05 - Check-in e Painel do Evento', () => {
  const app = buildApp();
  const worker = new GatewayWorker();

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await app.close();
    await pool.end();
  });

  it('F05-C1: aplica as mensagens de R10 na sequencia do contrato e conta um unico check-in', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const cookieB = await loginAs(app, 'org-b@catraca.local', 'SenhaOrgB123!');
    const cookiePart = await loginAs(app, 'participante@catraca.local', 'SenhaPart123!');

    const eventA = await createAndPublishEvent(app, cookieA, {
      name: 'Evento A',
      capacity: 5,
      priceCents: 10000
    });
    const eventB = await createAndPublishEvent(app, cookieB, {
      name: 'Evento B',
      capacity: 5,
      priceCents: 8000
    });

    const c1 = await buyOnShowcase(app, cookiePart, eventA, '4000000000000001');
    await processTicketJobNow(worker, c1.ticketId);
    const c2Declined = await buyOnShowcase(app, cookiePart, eventA, '4000000000000002');
    await processTicketJobNow(worker, c2Declined.ticketId);
    const c2Pending = await insertPartnerTicket(eventA, 'pending');
    const c3 = await insertPartnerTicket(eventB, 'confirmed');

    const first = await checkIn(app, cookieA, eventA, `  ${c1.code.toLowerCase()}  `);
    expect(first.statusCode).toBe(200);
    expect(first.json()).toEqual({ allowed: true, message: 'Entrada liberada' });

    const dashAfterFirst = await getDashboard(app, cookieA, eventA);
    expect(dashAfterFirst.json().checkIns).toBe(1);

    const second = await checkIn(app, cookieA, eventA, c1.code);
    expect(second.statusCode).toBe(200);
    expect(second.json()).toEqual({ allowed: false, message: 'Ingresso já utilizado' });

    const declined = await checkIn(app, cookieA, eventA, c2Declined.code);
    expect(declined.json()).toEqual({ allowed: false, message: 'Ingresso não confirmado' });

    const pending = await checkIn(app, cookieA, eventA, c2Pending.code);
    expect(pending.json()).toEqual({ allowed: false, message: 'Ingresso não confirmado' });

    const unknown = await checkIn(app, cookieA, eventA, 'ZZZZZZZZ');
    expect(unknown.json()).toEqual({
      allowed: false,
      message: 'Ingresso inválido para este evento'
    });

    const otherEvent = await checkIn(app, cookieA, eventA, c3.code);
    expect(otherEvent.json()).toEqual({
      allowed: false,
      message: 'Ingresso inválido para este evento'
    });
    expect(await isCheckedIn(c3.ticketId)).toBe(false);

    const dash = await getDashboard(app, cookieA, eventA);
    expect(dash.statusCode).toBe(200);
    expect(dash.json().checkIns).toBe(1);
    expect(dash.json().confirmed).toBe(1);
    expect(dash.json().pending).toBe(1);
  });

  it('R10: em evento cancelado, codigo invalido vem antes de Evento cancelado, que vem antes de nao confirmado e ja utilizado', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const cookieB = await loginAs(app, 'org-b@catraca.local', 'SenhaOrgB123!');

    const eventA = await createAndPublishEvent(app, cookieA, {
      name: 'Evento Cancelado',
      capacity: 5,
      priceCents: 10000
    });
    const eventB = await createAndPublishEvent(app, cookieB, {
      name: 'Evento B',
      capacity: 5,
      priceCents: 8000
    });

    const confirmed = await insertPartnerTicket(eventA, 'confirmed');
    const used = await insertPartnerTicket(eventA, 'confirmed');
    const pending = await insertPartnerTicket(eventA, 'pending');
    const otherEvent = await insertPartnerTicket(eventB, 'confirmed');

    expect((await checkIn(app, cookieA, eventA, used.code)).json()).toEqual({
      allowed: true,
      message: 'Entrada liberada'
    });

    await setEventStatusInDb(eventA, 'cancelled');

    expect((await checkIn(app, cookieA, eventA, 'ZZZZZZZZ')).json()).toEqual({
      allowed: false,
      message: 'Ingresso inválido para este evento'
    });
    expect((await checkIn(app, cookieA, eventA, otherEvent.code)).json()).toEqual({
      allowed: false,
      message: 'Ingresso inválido para este evento'
    });
    expect((await checkIn(app, cookieA, eventA, confirmed.code)).json()).toEqual({
      allowed: false,
      message: 'Evento cancelado'
    });
    expect((await checkIn(app, cookieA, eventA, pending.code)).json()).toEqual({
      allowed: false,
      message: 'Evento cancelado'
    });
    expect((await checkIn(app, cookieA, eventA, used.code)).json()).toEqual({
      allowed: false,
      message: 'Evento cancelado'
    });
    expect(await isCheckedIn(confirmed.ticketId)).toBe(false);
  });

  it('F05-C2: consolida vitrine e API com precos mistos de R$ 100 e R$ 150 (R03, R12)', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const cookiePart = await loginAs(app, 'participante@catraca.local', 'SenhaPart123!');

    const eventId = await createAndPublishEvent(app, cookieA, {
      name: 'Workshop Precos Mistos',
      capacity: 2,
      priceCents: 10000
    });

    const showcase = await buyOnShowcase(app, cookiePart, eventId, '4000000000000001');
    await processTicketJobNow(worker, showcase.ticketId);

    await insertPartnerTicket(eventId, 'declined', 'recusado@test.local');
    await insertPartnerTicket(eventId, 'confirmed', 'api1@test.local');

    const updateRes = await app.inject({
      method: 'PUT',
      url: `/api/organizer/events/${eventId}`,
      cookies: { catraca_token: cookieA },
      payload: {
        name: 'Workshop Precos Mistos',
        startsAt: futureIso(),
        location: 'Casa de Show',
        capacity: 3,
        priceCents: 15000
      }
    });
    expect(updateRes.statusCode).toBe(200);

    await insertPartnerTicket(eventId, 'confirmed', 'api2@test.local');

    const checkRes = await checkIn(app, cookieA, eventId, showcase.code);
    expect(checkRes.json()).toEqual({ allowed: true, message: 'Entrada liberada' });

    const dashRes = await getDashboard(app, cookieA, eventId);
    expect(dashRes.statusCode).toBe(200);
    expect(dashRes.json()).toEqual({
      confirmed: 3,
      pending: 0,
      checkIns: 1,
      availableSeats: 0,
      revenueCents: 35000,
      refunded: 0
    });
  });

  it('R05, R12: painel conta pendentes e estornados e zera vagas em evento cancelado', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');

    const eventId = await createAndPublishEvent(app, cookieA, {
      name: 'Evento Misto',
      capacity: 10,
      priceCents: 4000
    });

    await insertPartnerTicket(eventId, 'confirmed');
    await insertPartnerTicket(eventId, 'pending');
    await insertPartnerTicket(eventId, 'pending');
    await insertPartnerTicket(eventId, 'declined');
    await insertPartnerTicket(eventId, 'cancelled');
    await insertPartnerTicket(eventId, 'refunded');

    const before = await getDashboard(app, cookieA, eventId);
    expect(before.json()).toEqual({
      confirmed: 1,
      pending: 2,
      checkIns: 0,
      availableSeats: 7,
      revenueCents: 4000,
      refunded: 1
    });

    await setEventStatusInDb(eventId, 'cancelled');

    const after = await getDashboard(app, cookieA, eventId);
    expect(after.statusCode).toBe(200);
    expect(after.json().availableSeats).toBe(0);
  });

  it('F05-C3: isola painel e check-in por organizador, participante e visitante (R13)', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const cookieB = await loginAs(app, 'org-b@catraca.local', 'SenhaOrgB123!');
    const cookiePart = await loginAs(app, 'participante@catraca.local', 'SenhaPart123!');

    const eventA = await createAndPublishEvent(app, cookieA, {
      name: 'Evento Privado A',
      capacity: 5,
      priceCents: 5000
    });
    const ticket = await insertPartnerTicket(eventA, 'confirmed');

    const visitorDash = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventA}/dashboard`
    });
    expect(visitorDash.statusCode).toBe(401);
    const visitorCheck = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventA}/checkin`,
      payload: { code: ticket.code }
    });
    expect(visitorCheck.statusCode).toBe(401);

    const partDash = await getDashboard(app, cookiePart, eventA);
    expect(partDash.statusCode).toBe(403);
    const partCheck = await checkIn(app, cookiePart, eventA, ticket.code);
    expect(partCheck.statusCode).toBe(403);

    const dashB = await getDashboard(app, cookieB, eventA);
    expect(dashB.statusCode).toBe(403);
    expect(dashB.json()).toEqual({ error: 'forbidden' });
    const checkB = await checkIn(app, cookieB, eventA, ticket.code);
    expect(checkB.statusCode).toBe(403);
    expect(checkB.json()).toEqual({ error: 'forbidden' });

    expect(await isCheckedIn(ticket.ticketId)).toBe(false);
    const dashA = await getDashboard(app, cookieA, eventA);
    expect(dashA.statusCode).toBe(200);
    expect(dashA.json().checkIns).toBe(0);

    expect((await getDashboard(app, cookieA, 'evt_inexistente')).statusCode).toBe(404);
    expect((await checkIn(app, cookieA, 'evt_inexistente', ticket.code)).statusCode).toBe(404);

    const missingCode = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${eventA}/checkin`,
      cookies: { catraca_token: cookieA },
      payload: {}
    });
    expect(missingCode.statusCode).toBe(422);
  });
});
