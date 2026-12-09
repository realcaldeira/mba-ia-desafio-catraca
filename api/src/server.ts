import { buildApp } from './app.js';
import { config } from './config.js';
import { runMigrations } from './db/migrate.js';
import { runSeed } from './db/seed.js';

async function start() {
  await runMigrations();
  await runSeed();

  const app = buildApp();
  await app.listen({ port: config.port, host: '0.0.0.0' });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
