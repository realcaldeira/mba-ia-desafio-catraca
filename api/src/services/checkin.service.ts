import { pool } from '../db/pool.js';
import { DomainError, EventStatus } from './event.service.js';
import { TicketStatus } from './purchase.service.js';

export const CHECKIN_MESSAGES = {
  invalid: 'Ingresso inválido para este evento',
  eventCancelled: 'Evento cancelado',
  notConfirmed: 'Ingresso não confirmado',
  alreadyUsed: 'Ingresso já utilizado',
  allowed: 'Entrada liberada'
} as const;

export interface CheckInResult {
  allowed: boolean;
  message: string;
}

interface EventLockRow {
  id: string;
  organizer_id: string;
  status: EventStatus;
}

interface TicketCheckInRow {
  id: string;
  status: TicketStatus;
  checked_in: boolean;
}

function denied(message: string): CheckInResult {
  return { allowed: false, message };
}

export async function checkInTicket(
  organizerId: string,
  eventId: string,
  code: string
): Promise<CheckInResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const eventRes = await client.query<EventLockRow>(
      'SELECT id, organizer_id, status FROM events WHERE id = $1 FOR UPDATE',
      [eventId]
    );
    const event = eventRes.rows[0];
    if (!event) {
      throw new DomainError(404, 'event_not_found');
    }
    if (event.organizer_id !== organizerId) {
      throw new DomainError(403, 'forbidden');
    }

    const ticketRes = await client.query<TicketCheckInRow>(
      `
      SELECT id, status, checked_in
      FROM tickets
      WHERE event_id = $1 AND UPPER(code) = UPPER(TRIM($2))
      FOR UPDATE
      `,
      [eventId, code]
    );
    const ticket = ticketRes.rows[0];

    let result: CheckInResult;
    if (!ticket) {
      result = denied(CHECKIN_MESSAGES.invalid);
    } else if (event.status === 'cancelled') {
      result = denied(CHECKIN_MESSAGES.eventCancelled);
    } else if (ticket.status !== 'confirmed') {
      result = denied(CHECKIN_MESSAGES.notConfirmed);
    } else if (ticket.checked_in) {
      result = denied(CHECKIN_MESSAGES.alreadyUsed);
    } else {
      await client.query(
        `
        UPDATE tickets
        SET checked_in = TRUE, checked_in_at = NOW(), updated_at = NOW()
        WHERE id = $1
        `,
        [ticket.id]
      );
      result = { allowed: true, message: CHECKIN_MESSAGES.allowed };
    }

    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
