import { pool } from '../db/pool.js';
import { generateId } from '../utils/ids.js';
import { countOccupiedSeats } from './seat-counter.js';

export type EventStatus = 'draft' | 'published' | 'cancelled';

export interface EventRow {
  id: string;
  organizer_id: string;
  name: string;
  starts_at: Date;
  location: string;
  capacity: number;
  price_cents: number;
  status: EventStatus;
  created_at: Date;
  updated_at: Date;
}

export interface OrganizerEventDto {
  id: string;
  name: string;
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
  status: EventStatus;
  occupiedSeats: number;
  availableSeats: number;
}

export interface PublicEventDto {
  id: string;
  name: string;
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
  availableSeats: number;
}

export interface EventInput {
  name: string;
  startsAt: string;
  location: string;
  capacity: number;
  priceCents: number;
}

export class DomainError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string) {
    super(code);
    this.statusCode = statusCode;
    this.code = code;
  }
}

// Limite do tipo INTEGER do PostgreSQL, usado em capacity e price_cents.
const MAX_PG_INTEGER = 2_147_483_647;

function validateEventInput(input: EventInput): Date {
  if (!input.name.trim() || !input.location.trim()) {
    throw new DomainError(422, 'invalid_request');
  }
  if (
    !Number.isInteger(input.capacity) ||
    input.capacity < 1 ||
    input.capacity > MAX_PG_INTEGER
  ) {
    throw new DomainError(422, 'invalid_capacity');
  }
  if (
    !Number.isInteger(input.priceCents) ||
    input.priceCents <= 0 ||
    input.priceCents > MAX_PG_INTEGER
  ) {
    throw new DomainError(422, 'invalid_price');
  }
  const parsedDate = new Date(input.startsAt);
  if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now()) {
    throw new DomainError(422, 'starts_at_must_be_future');
  }
  return parsedDate;
}

function toOrganizerDto(row: EventRow, occupiedSeats: number): OrganizerEventDto {
  const availableSeats =
    row.status === 'cancelled' ? 0 : Math.max(0, row.capacity - occupiedSeats);
  return {
    id: row.id,
    name: row.name,
    startsAt: row.starts_at.toISOString(),
    location: row.location,
    capacity: row.capacity,
    priceCents: row.price_cents,
    status: row.status,
    occupiedSeats,
    availableSeats
  };
}

function toPublicDto(row: EventRow, occupiedSeats: number): PublicEventDto {
  return {
    id: row.id,
    name: row.name,
    startsAt: row.starts_at.toISOString(),
    location: row.location,
    capacity: row.capacity,
    priceCents: row.price_cents,
    availableSeats: Math.max(0, row.capacity - occupiedSeats)
  };
}

export async function createEvent(
  organizerId: string,
  input: EventInput
): Promise<OrganizerEventDto> {
  const startsAtDate = validateEventInput(input);
  const id = generateId('evt');

  const res = await pool.query<EventRow>(
    `
    INSERT INTO events (id, organizer_id, name, starts_at, location, capacity, price_cents, status)
    VALUES ($1, $2, $3, $4, $5, $6, $7, 'draft')
    RETURNING *
    `,
    [
      id,
      organizerId,
      input.name.trim(),
      startsAtDate,
      input.location.trim(),
      input.capacity,
      input.priceCents
    ]
  );

  return toOrganizerDto(res.rows[0], 0);
}

export async function listOrganizerEvents(
  organizerId: string
): Promise<OrganizerEventDto[]> {
  const res = await pool.query<EventRow>(
    `SELECT * FROM events WHERE organizer_id = $1 ORDER BY created_at DESC`,
    [organizerId]
  );

  const items: OrganizerEventDto[] = [];
  for (const row of res.rows) {
    const occupied = await countOccupiedSeats(pool, row.id);
    items.push(toOrganizerDto(row, occupied));
  }
  return items;
}

export async function getOrganizerEvent(
  organizerId: string,
  eventId: string
): Promise<OrganizerEventDto> {
  const res = await pool.query<EventRow>('SELECT * FROM events WHERE id = $1', [
    eventId
  ]);
  const row = res.rows[0];
  if (!row) {
    throw new DomainError(404, 'event_not_found');
  }
  if (row.organizer_id !== organizerId) {
    throw new DomainError(403, 'forbidden');
  }
  const occupied = await countOccupiedSeats(pool, row.id);
  return toOrganizerDto(row, occupied);
}

export async function updateEvent(
  organizerId: string,
  eventId: string,
  input: EventInput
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
    if (existing.status === 'cancelled') {
      throw new DomainError(409, 'event_cancelled');
    }

    const startsAtDate = validateEventInput(input);
    const occupied = await countOccupiedSeats(client, eventId);
    if (input.capacity < occupied) {
      throw new DomainError(422, 'capacity_below_occupied');
    }

    const updatedRes = await client.query<EventRow>(
      `
      UPDATE events
      SET name = $2,
          starts_at = $3,
          location = $4,
          capacity = $5,
          price_cents = $6,
          updated_at = NOW()
      WHERE id = $1
      RETURNING *
      `,
      [
        eventId,
        input.name.trim(),
        startsAtDate,
        input.location.trim(),
        input.capacity,
        input.priceCents
      ]
    );
    await client.query('COMMIT');
    return toOrganizerDto(updatedRes.rows[0], occupied);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function publishEvent(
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
    if (existing.status === 'cancelled') {
      throw new DomainError(409, 'event_cancelled');
    }

    const updatedRes = await client.query<EventRow>(
      `
      UPDATE events
      SET status = 'published', updated_at = NOW()
      WHERE id = $1
      RETURNING *
      `,
      [eventId]
    );
    const occupied = await countOccupiedSeats(client, eventId);
    await client.query('COMMIT');
    return toOrganizerDto(updatedRes.rows[0], occupied);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function listPublicEvents(): Promise<PublicEventDto[]> {
  const res = await pool.query<EventRow>(
    `SELECT * FROM events WHERE status = 'published' ORDER BY starts_at ASC`
  );
  const items: PublicEventDto[] = [];
  for (const row of res.rows) {
    const occupied = await countOccupiedSeats(pool, row.id);
    items.push(toPublicDto(row, occupied));
  }
  return items;
}

export async function getPublicEvent(eventId: string): Promise<PublicEventDto> {
  const res = await pool.query<EventRow>(
    `SELECT * FROM events WHERE id = $1 AND status = 'published'`,
    [eventId]
  );
  const row = res.rows[0];
  if (!row) {
    throw new DomainError(404, 'event_not_found');
  }
  const occupied = await countOccupiedSeats(pool, row.id);
  return toPublicDto(row, occupied);
}
