import { Pool, PoolClient } from 'pg';

export async function countOccupiedSeats(
  client: Pool | PoolClient,
  eventId: string
): Promise<number> {
  const res = await client.query<{ occupied: number }>(
    `
    SELECT COUNT(*)::int AS occupied
    FROM tickets
    WHERE event_id = $1 AND status IN ('pending', 'confirmed')
    `,
    [eventId]
  );
  return res.rows[0]?.occupied ?? 0;
}
