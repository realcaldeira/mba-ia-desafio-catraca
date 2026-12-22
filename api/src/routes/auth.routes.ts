import bcrypt from 'bcryptjs';
import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { AuthUser, signAuthToken } from '../auth/jwt.js';
import { AUTH_COOKIE_NAME, requireAuth } from '../auth/middlewares.js';
import { isUniqueViolation } from '../db/errors.js';
import { pool } from '../db/pool.js';
import { generateId } from '../utils/ids.js';

const registerSchema = z.object({
  name: z.string().trim().min(1),
  email: z.string().trim().email(),
  password: z.string().min(6)
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1)
});

const COOKIE_OPTIONS = {
  path: '/',
  httpOnly: true,
  sameSite: 'lax' as const
};

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/auth/register', async (request, reply) => {
    const parsed = registerSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(422).send({ error: 'invalid_request' });
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [
      email
    ]);
    if (existing.rowCount && existing.rowCount > 0) {
      return reply.code(409).send({ error: 'email_already_exists' });
    }

    const user: AuthUser = {
      id: generateId('usr'),
      name: parsed.data.name,
      email,
      role: 'participant'
    };
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);

    try {
      await pool.query(
        `INSERT INTO users (id, name, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)`,
        [user.id, user.name, user.email, passwordHash, user.role]
      );
    } catch (err) {
      // Dois cadastros simultâneos passam pelo SELECT acima; o UNIQUE decide.
      if (isUniqueViolation(err)) {
        return reply.code(409).send({ error: 'email_already_exists' });
      }
      throw err;
    }

    const token = signAuthToken(user);
    return reply.setCookie(AUTH_COOKIE_NAME, token, COOKIE_OPTIONS).code(201).send({ user });
  });

  app.post('/api/auth/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(422).send({ error: 'invalid_request' });
    }

    const email = parsed.data.email.toLowerCase();
    const result = await pool.query<{
      id: string;
      name: string;
      email: string;
      password_hash: string;
      role: 'organizer' | 'participant';
    }>('SELECT id, name, email, password_hash, role FROM users WHERE email = $1', [
      email
    ]);

    const row = result.rows[0];
    if (!row) {
      return reply.code(401).send({ error: 'invalid_credentials' });
    }

    const valid = await bcrypt.compare(parsed.data.password, row.password_hash);
    if (!valid) {
      return reply.code(401).send({ error: 'invalid_credentials' });
    }

    const user: AuthUser = {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role
    };
    const token = signAuthToken(user);
    return reply.setCookie(AUTH_COOKIE_NAME, token, COOKIE_OPTIONS).code(200).send({ user });
  });

  app.post('/api/auth/logout', async (_request, reply) => {
    return reply.clearCookie(AUTH_COOKIE_NAME, COOKIE_OPTIONS).code(204).send();
  });

  app.get('/api/auth/me', { preHandler: requireAuth }, async (request, reply) => {
    return reply.code(200).send({ user: request.authUser });
  });
}
