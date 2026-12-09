import { config } from '../config.js';
import { pool } from '../db/pool.js';
import { GatewayDecision } from './gateway.js';

const BATCH_LIMIT = 100;

export class GatewayWorker {
  private readonly pollMs: number;
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private inFlight: Promise<number> | null = null;

  constructor(pollMs: number = config.gatewayPollMs) {
    this.pollMs = pollMs;
  }

  start(): void {
    if (this.running) {
      return;
    }
    this.running = true;
    this.scheduleNext(this.pollMs);
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.inFlight) {
      await this.inFlight;
    }
  }

  private scheduleNext(delayMs: number): void {
    if (!this.running) {
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.tick();
    }, delayMs);
  }

  private async tick(): Promise<void> {
    if (!this.running) {
      return;
    }
    let processed = 0;
    try {
      const promise = this.processDueJobsOnce();
      this.inFlight = promise;
      processed = await promise;
    } catch (err) {
      console.error('GatewayWorker tick failed:', err);
    } finally {
      this.inFlight = null;
      if (this.running) {
        this.scheduleNext(processed >= BATCH_LIMIT ? 0 : this.pollMs);
      }
    }
  }

  async processDueJobsOnce(): Promise<number> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const jobsRes = await client.query<{
        id: string;
        ticket_id: string;
        decision: GatewayDecision;
        event_id: string;
      }>(
        `
        SELECT pj.id, pj.ticket_id, pj.decision, t.event_id
        FROM payment_jobs pj
        JOIN tickets t ON t.id = pj.ticket_id
        WHERE pj.processed_at IS NULL
          AND pj.process_at <= NOW()
        ORDER BY pj.process_at ASC
        LIMIT $1
        FOR UPDATE OF pj SKIP LOCKED
        `,
        [BATCH_LIMIT]
      );

      if (jobsRes.rows.length === 0) {
        await client.query('COMMIT');
        return 0;
      }

      const eventIds = [...new Set(jobsRes.rows.map((row) => row.event_id))].sort();
      for (const eventId of eventIds) {
        await client.query('SELECT id FROM events WHERE id = $1 FOR UPDATE', [
          eventId
        ]);
      }

      for (const job of jobsRes.rows) {
        await client.query(
          `
          UPDATE tickets
          SET status = $2, updated_at = NOW()
          WHERE id = $1
            AND status = 'pending'
            AND EXISTS (
              SELECT 1
              FROM events e
              WHERE e.id = tickets.event_id
                AND e.status = 'published'
            )
          `,
          [job.ticket_id, job.decision]
        );

        await client.query(
          `UPDATE payment_jobs SET processed_at = NOW() WHERE id = $1`,
          [job.id]
        );
      }

      await client.query('COMMIT');
      return jobsRes.rows.length;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}
