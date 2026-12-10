import { pool } from '../db/pool.js';
import { DomainError, EventStatus } from './event.service.js';

export interface EventDashboardDto {
  confirmed: number;
  pending: number;
  checkIns: number;
  availableSeats: number;
  revenueCents: number;
  refunded: number;
}

interface EventDashboardRow {
  organizer_id: string;
  status: EventStatus;
  capacity: number;
}

interface TicketAggregateRow {
  confirmed: number;
  pending: number;
  check_ins: number;
  refunded: number;
  revenue_cents: string;
}

export async function getEventDashboard(
  organizerId: string,
  eventId: string
): Promise<EventDashboardDto> {
  const eventRes = await pool.query<EventDashboardRow>(
    'SELECT organizer_id, status, capacity FROM events WHERE id = $1',
    [eventId]
  );
  const event = eventRes.rows[0];
  if (!event) {
    throw new DomainError(404, 'event_not_found');
  }
  if (event.organizer_id !== organizerId) {
    throw new DomainError(403, 'forbidden');
  }

  const aggRes = await pool.query<TicketAggregateRow>(
    `
    SELECT
      COUNT(*) FILTER (WHERE status = 'confirmed')::int AS confirmed,
      COUNT(*) FILTER (WHERE status = 'pending')::int AS pending,
      COUNT(*) FILTER (WHERE status = 'confirmed' AND checked_in)::int AS check_ins,
      COUNT(*) FILTER (WHERE status = 'refunded')::int AS refunded,
      COALESCE(SUM(price_cents) FILTER (WHERE status = 'confirmed'), 0)::text AS revenue_cents
    FROM tickets
    WHERE event_id = $1
    `,
    [eventId]
  );

  const row = aggRes.rows[0];
  const confirmed = row.confirmed;
  const pending = row.pending;
  const availableSeats =
    event.status === 'cancelled'
      ? 0
      : Math.max(0, event.capacity - (confirmed + pending));

  return {
    confirmed,
    pending,
    checkIns: row.check_ins,
    availableSeats,
    revenueCents: Number(row.revenue_cents),
    refunded: row.refunded
  };
}
