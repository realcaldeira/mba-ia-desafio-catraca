import { z } from 'zod';
import { pool } from '../db/pool.js';
import { generateId, generateTicketCode } from '../utils/ids.js';
import { DomainError, EventStatus } from './event.service.js';
import { evaluateCardForGateway } from './gateway.js';
import { countOccupiedSeats } from './seat-counter.js';

export type TicketStatus =
  | 'pending'
  | 'confirmed'
  | 'declined'
  | 'cancelled'
  | 'refunded';

export interface PurchaseInput {
  eventId: string;
  buyerEmail: string;
  cardNumber: string;
  userId?: string;
}

export interface PurchaseResult {
  ticketId: string;
  code: string;
  status: 'pending';
}

export interface UserTicketDto {
  ticketId: string;
  code: string;
  status: TicketStatus;
  priceCents: number;
  checkedIn: boolean;
  createdAt: string;
  event: {
    id: string;
    name: string;
    startsAt: string;
    location: string;
    status: EventStatus;
  };
}

const purchaseInputSchema = z.object({
  eventId: z.string().trim().min(1),
  buyerEmail: z.string().trim().email(),
  cardNumber: z.string().regex(/^\d{16}$/)
});

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === '23505'
  );
}

export async function purchaseTicket(
  input: PurchaseInput
): Promise<PurchaseResult> {
  const parsed = purchaseInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new DomainError(422, 'invalid_request');
  }

  const eventId = parsed.data.eventId;
  const buyerEmail = parsed.data.buyerEmail.toLowerCase();
  const cardNumber = parsed.data.cardNumber;
  const userId = input.userId ?? null;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const eventRes = await client.query<{
      id: string;
      status: EventStatus;
      capacity: number;
      price_cents: number;
    }>(
      'SELECT id, status, capacity, price_cents FROM events WHERE id = $1 FOR UPDATE',
      [eventId]
    );

    const event = eventRes.rows[0];
    if (!event || event.status !== 'published') {
      throw new DomainError(404, 'event_not_available');
    }

    const occupied = await countOccupiedSeats(client, eventId);
    if (occupied >= event.capacity) {
      throw new DomainError(409, 'sold_out');
    }

    const ticketId = generateId('tkt');
    let code = '';
    let inserted = false;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      code = generateTicketCode();
      await client.query('SAVEPOINT insert_ticket');
      try {
        await client.query(
          `
          INSERT INTO tickets (id, event_id, user_id, buyer_email, code, status, price_cents)
          VALUES ($1, $2, $3, $4, $5, 'pending', $6)
          `,
          [ticketId, eventId, userId, buyerEmail, code, event.price_cents]
        );
        await client.query('RELEASE SAVEPOINT insert_ticket');
        inserted = true;
        break;
      } catch (err) {
        await client.query('ROLLBACK TO SAVEPOINT insert_ticket');
        if (!isUniqueViolation(err) || attempt === 4) {
          throw err;
        }
      }
    }

    if (!inserted) {
      throw new Error('Failed to generate unique ticket code');
    }

    const { decision, delayMs } = evaluateCardForGateway(cardNumber);
    const jobId = generateId('job');
    await client.query(
      `
      INSERT INTO payment_jobs (id, ticket_id, decision, process_at)
      VALUES ($1, $2, $3, NOW() + make_interval(secs => $4))
      `,
      [jobId, ticketId, decision, delayMs / 1000]
    );

    await client.query('COMMIT');
    return {
      ticketId,
      code,
      status: 'pending'
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function listUserTickets(userId: string): Promise<UserTicketDto[]> {
  const res = await pool.query<{
    ticket_id: string;
    code: string;
    status: TicketStatus;
    price_cents: number;
    checked_in: boolean;
    created_at: Date;
    event_id: string;
    event_name: string;
    event_starts_at: Date;
    event_location: string;
    event_status: EventStatus;
  }>(
    `
    SELECT
      t.id AS ticket_id,
      t.code,
      t.status,
      t.price_cents,
      t.checked_in,
      t.created_at,
      e.id AS event_id,
      e.name AS event_name,
      e.starts_at AS event_starts_at,
      e.location AS event_location,
      e.status AS event_status
    FROM tickets t
    JOIN events e ON e.id = t.event_id
    WHERE t.user_id = $1
    ORDER BY t.created_at DESC
    `,
    [userId]
  );

  return res.rows.map((row) => ({
    ticketId: row.ticket_id,
    code: row.code,
    status: row.status,
    priceCents: row.price_cents,
    checkedIn: row.checked_in,
    createdAt: row.created_at.toISOString(),
    event: {
      id: row.event_id,
      name: row.event_name,
      startsAt: row.event_starts_at.toISOString(),
      location: row.event_location,
      status: row.event_status
    }
  }));
}
