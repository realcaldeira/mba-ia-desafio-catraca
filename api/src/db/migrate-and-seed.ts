import { runMigrations } from './migrate.js';
import { pool } from './pool.js';
import { runSeed } from './seed.js';

async function main() {
  await runMigrations();
  await runSeed();
  await pool.end();
}

main().catch((err) => {
  console.error('Migration/seed failed:', err);
  process.exit(1);
});
