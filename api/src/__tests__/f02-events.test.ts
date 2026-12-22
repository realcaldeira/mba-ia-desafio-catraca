import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { pool } from '../db/pool.js';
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

function pastIso(daysAgo = 1): string {
  return new Date(Date.now() - daysAgo * 86400_000).toISOString();
}

describe('F02 - Gestao de Eventos e Vitrine', () => {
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

  it('evento nasce draft fora da vitrine e aparece apos publicacao (R02)', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      cookies: { catraca_token: cookieA },
      payload: {
        name: 'Jazz no Porao',
        startsAt: futureIso(30),
        location: 'Porao Central',
        capacity: 2,
        priceCents: 10000
      }
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json().event;
    expect(created.status).toBe('draft');

    const vitrineBefore = await app.inject({ method: 'GET', url: '/api/events' });
    expect(vitrineBefore.statusCode).toBe(200);
    expect(vitrineBefore.json().events).toHaveLength(0);

    const publishRes = await app.inject({
      method: 'POST',
      url: `/api/organizer/events/${created.id}/publish`,
      cookies: { catraca_token: cookieA }
    });
    expect(publishRes.statusCode).toBe(200);
    expect(publishRes.json().event.status).toBe('published');

    const vitrineAfter = await app.inject({ method: 'GET', url: '/api/events' });
    expect(vitrineAfter.json().events).toHaveLength(1);
    expect(vitrineAfter.json().events[0].id).toBe(created.id);
    expect(vitrineAfter.json().events[0].availableSeats).toBe(2);
    expect(vitrineAfter.json().events[0].priceCents).toBe(10000);
  });

  it('rejeita data no passado na criacao e edicao e valida lotacao/preco (R01, R03)', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');

    const badDate = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      cookies: { catraca_token: cookieA },
      payload: {
        name: 'Ontem',
        startsAt: pastIso(1),
        location: 'Bar',
        capacity: 10,
        priceCents: 5000
      }
    });
    expect(badDate.statusCode).toBe(422);

    const badCapacity = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      cookies: { catraca_token: cookieA },
      payload: {
        name: 'Zero Cap',
        startsAt: futureIso(10),
        location: 'Bar',
        capacity: 0,
        priceCents: 5000
      }
    });
    expect(badCapacity.statusCode).toBe(422);

    const badPrice = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      cookies: { catraca_token: cookieA },
      payload: {
        name: 'Zero Price',
        startsAt: futureIso(10),
        location: 'Bar',
        capacity: 10,
        priceCents: 0
      }
    });
    expect(badPrice.statusCode).toBe(422);

    // Acima do INTEGER do PostgreSQL: 422 da validação, não 500 do banco.
    for (const [field, error] of [
      ['capacity', 'invalid_capacity'],
      ['priceCents', 'invalid_price']
    ] as const) {
      const overflow = await app.inject({
        method: 'POST',
        url: '/api/organizer/events',
        cookies: { catraca_token: cookieA },
        payload: {
          name: 'Numero Gigante',
          startsAt: futureIso(10),
          location: 'Bar',
          capacity: 10,
          priceCents: 5000,
          [field]: 2_147_483_648
        }
      });
      expect(overflow.statusCode).toBe(422);
      expect(overflow.json()).toEqual({ error });
    }

    const created = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      cookies: { catraca_token: cookieA },
      payload: {
        name: 'Amanha',
        startsAt: futureIso(10),
        location: 'Bar',
        capacity: 2,
        priceCents: 10000
      }
    });
    const eventId = created.json().event.id;

    const badEdit = await app.inject({
      method: 'PUT',
      url: `/api/organizer/events/${eventId}`,
      cookies: { catraca_token: cookieA },
      payload: {
        name: 'Amanha',
        startsAt: pastIso(1),
        location: 'Bar',
        capacity: 2,
        priceCents: 10000
      }
    });
    expect(badEdit.statusCode).toBe(422);

    const badEditCapacity = await app.inject({
      method: 'PUT',
      url: `/api/organizer/events/${eventId}`,
      cookies: { catraca_token: cookieA },
      payload: {
        name: 'Amanha',
        startsAt: futureIso(10),
        location: 'Bar',
        capacity: 0,
        priceCents: 10000
      }
    });
    expect(badEditCapacity.statusCode).toBe(422);

    const badEditPrice = await app.inject({
      method: 'PUT',
      url: `/api/organizer/events/${eventId}`,
      cookies: { catraca_token: cookieA },
      payload: {
        name: 'Amanha',
        startsAt: futureIso(10),
        location: 'Bar',
        capacity: 2,
        priceCents: 0
      }
    });
    expect(badEditPrice.statusCode).toBe(422);

    const validEdit = await app.inject({
      method: 'PUT',
      url: `/api/organizer/events/${eventId}`,
      cookies: { catraca_token: cookieA },
      payload: {
        name: 'Amanha Editado',
        startsAt: futureIso(12),
        location: 'Bar Novo',
        capacity: 3,
        priceCents: 15000
      }
    });
    expect(validEdit.statusCode).toBe(200);
    expect(validEdit.json().event.name).toBe('Amanha Editado');
    expect(validEdit.json().event.capacity).toBe(3);
    expect(validEdit.json().event.priceCents).toBe(15000);
  });

  it('isola eventos entre organizadores, participante e visitante (R13, CF-01)', async () => {
    const cookieA = await loginAs(app, 'org-a@catraca.local', 'SenhaOrgA123!');
    const cookieB = await loginAs(app, 'org-b@catraca.local', 'SenhaOrgB123!');
    const cookiePart = await loginAs(
      app,
      'participante@catraca.local',
      'SenhaPart123!'
    );

    const created = await app.inject({
      method: 'POST',
      url: '/api/organizer/events',
      cookies: { catraca_token: cookieA },
      payload: {
        name: 'Show Secreto A',
        startsAt: futureIso(15),
        location: 'Sala A',
        capacity: 5,
        priceCents: 8000
      }
    });
    const eventId = created.json().event.id;

    const listB = await app.inject({
      method: 'GET',
      url: '/api/organizer/events',
      cookies: { catraca_token: cookieB }
    });
    expect(listB.statusCode).toBe(200);
    expect(listB.json().events).toHaveLength(0);

    const directB = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventId}`,
      cookies: { catraca_token: cookieB }
    });
    expect(directB.statusCode).toBe(403);
    expect(directB.body).not.toContain('Show Secreto A');

    const directPart = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventId}`,
      cookies: { catraca_token: cookiePart }
    });
    expect(directPart.statusCode).toBe(403);

    const directAnon = await app.inject({
      method: 'GET',
      url: `/api/organizer/events/${eventId}`
    });
    expect(directAnon.statusCode).toBe(401);
  });
});
