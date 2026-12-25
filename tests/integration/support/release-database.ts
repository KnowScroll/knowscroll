import { randomBytes } from 'node:crypto';
import { inject } from 'vitest';
import { TEST_DATABASE_PREFIX, databaseUrl, quoteIdentifier, withAdmin } from './admin.js';

/** A database as the deployed `migrate.js` leaves it, cloned from the run's template and owned by one test file. */
export async function createMigratedDatabase(
  purpose: string,
): Promise<{ readonly name: string; readonly url: string; drop(): Promise<void> }> {
  const template = inject('releaseTemplate');
  const name = `${TEST_DATABASE_PREFIX}${purpose}_${randomBytes(4).toString('hex')}`;
  await withAdmin((client) =>
    client.query(`create database ${quoteIdentifier(name)} template ${quoteIdentifier(template)}`),
  );
  return {
    name,
    url: databaseUrl(name),
    async drop() {
      await withAdmin((client) => client.query(`drop database if exists ${quoteIdentifier(name)} with (force)`));
    },
  };
}
