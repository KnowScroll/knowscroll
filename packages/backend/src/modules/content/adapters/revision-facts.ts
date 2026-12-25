import { sql, type Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';

/** An exact revision, in the columns the reads select it by. */
export interface RevisionKey {
  readonly asset_id: string;
  readonly asset_revision: number;
}

/** What names one stored revision for good, in the columns of `content.asset_revisions`. */
export interface RevisionIdentity extends RevisionKey {
  readonly document_sha256: string;
  readonly admitted_at: Date;
}

export const revisionKey = (key: RevisionKey): string => `${key.asset_id}@${String(key.asset_revision)}`;

/**
 * SQL: the row is one of these exact revisions. One statement, however many there are.
 *
 * @param assetColumn the query's column holding the asset id
 * @param revisionColumn the query's column holding the revision
 */
export const isOneOf = (keys: readonly RevisionKey[], assetColumn = 'r.asset_id', revisionColumn = 'r.revision') =>
  sql`(${sql.ref(assetColumn)},${sql.ref(revisionColumn)}) in (select * from unnest(${keys.map((key) => key.asset_id)}::uuid[],${keys.map((key) => key.asset_revision)}::int[]))`;

/**
 * Facts that code derives from the stored bytes of a revision, remembered for the life of the process, so a read of many revisions
 * neither fetches nor checks again a document it has already read.
 *
 * Only facts of the bytes belong here: the document and its provenance are written once (0010: a change is a new revision), so they
 * cannot go stale, and a deploy starts a new process, so they never outlive the code that derived them. The `reading_facts` column is
 * not one of them: an import refreshes it in place. Whether a revision may be read at all (withdrawn, held, retired, no longer
 * current, its coverage head) changes too: ask the database every time, and look here only for the rows it returned. Never keep
 * anything about a person, or anything a client declared.
 *
 * An entry is named by asset, revision, document hash and moment of admission. The last two tell apart a revision that the old
 * Scroll cleanup removed and an import admitted again under the same number, and two databases in one process. Past `limit`
 * entries the oldest goes.
 *
 * `read` fetches what `derive` needs of the revisions not remembered yet, in one statement.
 */
export function makeRevisionFacts<Stored extends RevisionIdentity, Facts extends object>(
  limit: number,
  read: (db: Kysely<Database>, keys: readonly RevisionKey[]) => Promise<readonly Stored[]>,
  derive: (stored: Stored) => Facts,
) {
  const remembered = new Map<string, Facts>();
  const nameOf = (row: RevisionIdentity) =>
    `${revisionKey(row)}#${row.document_sha256}#${String(row.admitted_at.getTime())}`;

  /** The facts of a revision whose stored bytes the caller already holds. */
  function ofStored(stored: Stored): Facts {
    const name = nameOf(stored);
    const known = remembered.get(name);
    if (known !== undefined) return known;
    const facts = derive(stored);
    if (remembered.size >= limit) {
      const oldest = remembered.keys().next();
      if (!oldest.done) remembered.delete(oldest.value);
    }
    remembered.set(name, facts);
    return facts;
  }

  /**
   * A lookup of the facts of `rows`. It derives when asked, so a revision whose bytes make `derive` throw fails only the caller
   * that needs it. It gives `undefined` for a revision that was removed after `rows` were read.
   */
  async function ofRows(
    db: Kysely<Database>,
    rows: readonly RevisionIdentity[],
  ): Promise<(row: RevisionIdentity) => Facts | undefined> {
    // Taken before the wait below: another read may push an entry out meanwhile.
    const known = new Map(
      rows.flatMap((row) => {
        const facts = remembered.get(nameOf(row));
        return facts === undefined ? [] : [[nameOf(row), facts] as const];
      }),
    );
    const unread = rows.filter((row) => !known.has(nameOf(row)));
    const stored = new Map((unread.length === 0 ? [] : await read(db, unread)).map((row) => [nameOf(row), row]));
    return (row) => {
      const bytes = stored.get(nameOf(row));
      return known.get(nameOf(row)) ?? (bytes === undefined ? undefined : ofStored(bytes));
    };
  }

  return { ofStored, ofRows };
}
