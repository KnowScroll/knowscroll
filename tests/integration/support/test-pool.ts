import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { TEST_DATABASE_PREFIX, databaseUrl, quoteIdentifier, withAdmin } from './admin.js';

const poolMigrations = new URL('../../../ops/pool/migrations/', import.meta.url);

const FIXTURE_APPROVAL = 'fixture: earlier v1 spend';

/** A disposable shared pool: the real pool functions on a throwaway database. */
export interface TestPool {
  readonly client: pg.Pool;
  readonly name: string;
  /** Settles `cents` of earlier spend, as v1's orders did, in the pool's own functions. */
  seedSettled(cents: number): Promise<void>;
  /** Applies the cap migration (0005) once the earlier spend is seeded. */
  raiseCap(): Promise<void>;
  budget(): Promise<{ cap_cents: number; committed_cents: number; left_cents: number }>;
  drop(): Promise<void>;
}

async function applyPoolMigration(client: pg.Pool, name: string): Promise<void> {
  await client.query(await readFile(new URL(name, poolMigrations), 'utf8'));
}

/** The pool as v1 left it (migrations 0001 and 0002, cap 700), ready for `seedSettled` and `raiseCap`. */
export async function createTestPool(): Promise<TestPool> {
  const name = `${TEST_DATABASE_PREFIX}pool_${randomBytes(4).toString('hex')}`;
  await withAdmin((admin) => admin.query(`create database ${quoteIdentifier(name)}`));
  const client = new pg.Pool({ connectionString: databaseUrl(name), max: 4 });
  await applyPoolMigration(client, '0001_shared_pool.sql');
  await applyPoolMigration(client, '0002_cap_seven_dollars.sql');
  let seeded = 0;
  return {
    client,
    name,
    async seedSettled(cents) {
      // One order is at most 500 cents in the pool, so a larger sum is several orders.
      for (let left = cents; left > 0; left -= 100) {
        const spent = Math.min(100, left);
        const digest = randomBytes(32).toString('hex');
        const requestId = `ks-reel-${digest.slice(0, 32)}-1`;
        await client.query('select * from pool_claim($1,$2,1,$3,$4,$5,$6,$7)', [
          requestId,
          digest,
          'video',
          randomBytes(32).toString('hex'),
          'dev',
          spent,
          FIXTURE_APPROVAL,
        ]);
        await client.query('select pool_settle($1,$2,$3,$4,$5)', [
          requestId,
          'dev',
          'completed',
          spent,
          `fixture-run-${++seeded}`,
        ]);
      }
    },
    raiseCap: () => applyPoolMigration(client, '0005_cap_four_dollars_more.sql'),
    async budget() {
      return (await client.query('select * from pool_budget_status()')).rows[0] as {
        cap_cents: number;
        committed_cents: number;
        left_cents: number;
      };
    },
    async drop() {
      await client.end();
      await withAdmin((admin) => admin.query(`drop database if exists ${quoteIdentifier(name)} with (force)`));
    },
  };
}
