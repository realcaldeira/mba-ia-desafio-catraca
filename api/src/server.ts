import { buildApp } from './app.js';
import { config } from './config.js';
import { runMigrations } from './db/migrate.js';
import { pool } from './db/pool.js';
import { runSeed } from './db/seed.js';
import { GatewayWorker } from './services/gateway.worker.js';

async function start() {
  await runMigrations();
  await runSeed();

  const app = buildApp();
  const worker = new GatewayWorker();

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    await worker.stop();
    await app.close();
    await pool.end();
    process.exit(0);
  };

  process.on('SIGINT', () => {
    void shutdown();
  });
  process.on('SIGTERM', () => {
    void shutdown();
  });

  await app.listen({ port: config.port, host: '0.0.0.0' });
  worker.start();
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
