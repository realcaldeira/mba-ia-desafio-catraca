import { timingSafeEqual } from 'node:crypto';
import { FastifyReply, FastifyRequest } from 'fastify';
import { config } from '../config.js';
import { AuthUser, verifyAuthToken } from './jwt.js';

export const AUTH_COOKIE_NAME = 'catraca_token';

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthUser;
  }
}

export function extractUserFromRequest(request: FastifyRequest): AuthUser | null {
  const token = request.cookies[AUTH_COOKIE_NAME];
  if (!token) {
    return null;
  }
  return verifyAuthToken(token);
}

export async function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const user = extractUserFromRequest(request);
  if (!user) {
    reply.code(401).send({ error: 'unauthorized' });
    return;
  }
  request.authUser = user;
}

export async function requireOrganizer(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const user = extractUserFromRequest(request);
  if (!user) {
    reply.code(401).send({ error: 'unauthorized' });
    return;
  }
  if (user.role !== 'organizer') {
    reply.code(403).send({ error: 'forbidden' });
    return;
  }
  request.authUser = user;
}

function sameKey(received: string, expected: string): boolean {
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function requirePartnerApiKey(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const rawKey = request.headers['x-api-key'];
  const key = Array.isArray(rawKey) ? rawKey[0] : rawKey;
  if (!key || !sameKey(key, config.partnerApiKey)) {
    reply.code(401).send({ error: 'unauthorized' });
    return;
  }
}
