import { runMigrations } from '../../db/migrate.js';
import { pool } from '../../db/pool.js';
import { runSeed } from '../../db/seed.js';

export async function resetDatabase(): Promise<void> {
  await runMigrations();
  await pool.query('TRUNCATE TABLE users CASCADE');
  await runSeed();
}
