import { Pool } from 'pg';
import { config } from '../config.js';

export const pool = new Pool({
  connectionString: config.databaseUrl,
  max: 45,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});
