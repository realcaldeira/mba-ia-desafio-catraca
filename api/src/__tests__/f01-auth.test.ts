import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { config } from '../config.js';
import { pool } from '../db/pool.js';
import { runSeed } from '../db/seed.js';
import { resetDatabase } from './helpers/db.js';

describe('F01 - Identidade e Acesso', () => {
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

  it('seed e idempotente e permite login dos 3 usuarios', async () => {
    await runSeed();
    await runSeed();

    const credentials = [
      ['org-a@catraca.local', 'SenhaOrgA123!', 'organizer'],
      ['org-b@catraca.local', 'SenhaOrgB123!', 'organizer'],
      ['participante@catraca.local', 'SenhaPart123!', 'participant']
    ] as const;

    for (const [email, password, role] of credentials) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email, password }
      });
      expect(res.statusCode).toBe(200);
      expect(res.json().user.role).toBe(role);
      expect(res.headers['set-cookie']).toBeDefined();
    }
  });

  it('cadastros simultaneos com o mesmo e-mail: um 201 e o outro 409', async () => {
    const register = () =>
      app.inject({
        method: 'POST',
        url: '/api/auth/register',
        payload: { name: 'Maria', email: 'corrida@example.com', password: 'password123' }
      });

    const responses = await Promise.all([register(), register()]);
    expect(responses.map((res) => res.statusCode).sort()).toEqual([201, 409]);
    const conflict = responses.find((res) => res.statusCode === 409);
    expect(conflict?.json()).toEqual({ error: 'email_already_exists' });
  });

  it('cadastra novo participante, autentica e bloqueia area de organizador (R13)', async () => {
    const registerRes = await app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        name: 'Maria Nova',
        email: 'maria@example.com',
        password: 'password123'
      }
    });
    expect(registerRes.statusCode).toBe(201);
    expect(registerRes.json().user.role).toBe('participant');
    const cookie = registerRes.cookies.find((c) => c.name === 'catraca_token');
    expect(cookie).toBeDefined();

    const meRes = await app.inject({
      method: 'GET',
      url: '/api/auth/me',
      cookies: { catraca_token: cookie!.value }
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().user.email).toBe('maria@example.com');

    const unauthOrg = await app.inject({
      method: 'GET',
      url: '/api/organizer/ping'
    });
    expect(unauthOrg.statusCode).toBe(401);

    const partOrg = await app.inject({
      method: 'GET',
      url: '/api/organizer/ping',
      cookies: { catraca_token: cookie!.value }
    });
    expect(partOrg.statusCode).toBe(403);
  });

  it('rejeita X-Api-Key ausente ou invalida com 401 unauthorized', async () => {
    const missing = await app.inject({
      method: 'GET',
      url: '/api/partner/ping'
    });
    expect(missing.statusCode).toBe(401);
    expect(missing.json()).toEqual({ error: 'unauthorized' });

    const invalid = await app.inject({
      method: 'GET',
      url: '/api/partner/ping',
      headers: { 'x-api-key': 'errada' }
    });
    expect(invalid.statusCode).toBe(401);
    expect(invalid.json()).toEqual({ error: 'unauthorized' });

    const valid = await app.inject({
      method: 'GET',
      url: '/api/partner/ping',
      headers: { 'x-api-key': config.partnerApiKey }
    });
    expect(valid.statusCode).toBe(200);
  });
});
