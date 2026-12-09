import { Pool, PoolClient } from 'pg';

export async function countOccupiedSeats(
  _client: Pool | PoolClient,
  _eventId: string
): Promise<number> {
  return 0;
}
