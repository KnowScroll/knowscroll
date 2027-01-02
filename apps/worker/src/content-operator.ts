import { ConfigurationError, readContentOperatorConfig } from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { createDatabase, type Database, type DatabaseHandle } from '@knowscroll/backend/infrastructure/postgres';

/** What the operator's commands about one stored Scroll share: how it is named on the command line, and the database they run over. */

const ASSET_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A positive revision number from the command line, or `undefined` when it is anything else. */
export function parseRevision(raw: string | undefined): number | undefined {
  const revision = raw === undefined ? Number.NaN : Number(raw);
  return Number.isInteger(revision) && revision >= 1 && revision <= 1_000_000 ? revision : undefined;
}

/** The id of an asset from the command line, or `undefined` when it is anything else. */
export const parseAssetId = (raw: string | undefined): string | undefined =>
  raw !== undefined && ASSET_ID.test(raw) ? raw.toLowerCase() : undefined;

/** Runs one command over its own database handle. Shared content only: no provider, no personal root. */
export async function withContentDatabase(
  reasonCode: string,
  logEvent: LogEvent,
  work: (db: DatabaseHandle<Database>['db']) => Promise<number>,
): Promise<number> {
  try {
    const config = readContentOperatorConfig(process.env);
    const database = createDatabase<Database>(config.database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    try {
      return await work(database.db);
    } finally {
      await database.close();
    }
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.crashed', { reasonCode, error });
    return 1;
  }
}
