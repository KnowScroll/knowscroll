import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import type { Database } from '../postgres/database.js';

/** The PostgreSQL channel that says that feature control was saved. */
export const FEATURES_CHANGED_CHANNEL = 'ks_features_changed';

/** It says only that something was saved. Every API process works out for its own sockets whose answer changed. */
export const FeaturesChangedNoticeSchema = z.object({ v: z.literal(1) });

/**
 * Queues the notice in the transaction that saves feature control; PostgreSQL delivers it after commit. Disposable: an API process
 * that missed it asks for itself within seconds.
 */
export async function notifyFeaturesChanged(trx: Transaction<Database>): Promise<void> {
  await sql`select pg_notify(${FEATURES_CHANGED_CHANNEL}, ${JSON.stringify(FeaturesChangedNoticeSchema.parse({ v: 1 }))})`.execute(
    trx,
  );
}
