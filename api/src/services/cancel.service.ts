import { pool } from '../db/pool.js';
import { DomainError, EventRow, OrganizerEventDto } from './event.service.js';

export async function cancelEvent(
  organizerId: string,
  eventId: string
): Promise<OrganizerEventDto> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const existingRes = await client.query<EventRow>(
      'SELECT * FROM events WHERE id = $1 FOR UPDATE',
      [eventId]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new DomainError(404, 'event_not_found');
    }
    if (existing.organizer_id !== organizerId) {
      throw new DomainError(403, 'forbidden');
    }
    if (existing.status !== 'published') {
      throw new DomainError(409, 'event_cannot_be_cancelled');
    }

    const updatedRes = await client.query<EventRow>(
      `
      UPDATE events
      SET status = 'cancelled', updated_at = NOW()
      WHERE id = $1
      RETURNING *
      `,
      [eventId]
    );

    await client.query(
      `
      UPDATE tickets
      SET status = 'refunded', updated_at = NOW()
      WHERE event_id = $1 AND status = 'confirmed'
      `,
      [eventId]
    );

    await client.query(
      `
      UPDATE tickets
      SET status = 'cancelled', updated_at = NOW()
      WHERE event_id = $1 AND status = 'pending'
      `,
      [eventId]
    );

    await client.query('COMMIT');

    const updated = updatedRes.rows[0];
    return {
      id: updated.id,
      name: updated.name,
      startsAt: updated.starts_at.toISOString(),
      location: updated.location,
      capacity: updated.capacity,
      priceCents: updated.price_cents,
      status: updated.status,
      occupiedSeats: 0,
      availableSeats: 0
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
