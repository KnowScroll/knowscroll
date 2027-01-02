import { sql, type Kysely, type Transaction } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';

/**
 * The keys of every stored recipe whose Scroll is served. `content regenerate --only all-published` adds them to the recipes of the code, whose
 * standing the caller reads itself.
 */
export async function readProducedStoredRecipeKeys(
  db: Kysely<Database> | Transaction<Database>,
): Promise<readonly string[]> {
  const { rows } = await sql<{
    key: string;
  }>`select key from content.recipes where status = 'produced' order by key`.execute(db);
  return rows.map((row) => row.key);
}
