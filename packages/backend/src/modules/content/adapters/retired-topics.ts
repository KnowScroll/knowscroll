import { sql, type Kysely, type Transaction } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';

type Queryable = Kysely<Database> | Transaction<Database>;

/**
 * Which of these topics are turned down: retired in the catalogue (a release retired the node, as `content topic reject` does and as a
 * plan that stops naming a topic does), or rejected by the owner as a grown topic (the decision is recorded before its release, so a
 * release that was refused still leaves the topic turned down). A topic that waits for a decision is not one of them: its recipes are
 * produced and read as any other's. Shared tables only.
 */
export async function readRetiredTopics(db: Queryable, topicIds: readonly string[]): Promise<ReadonlySet<string>> {
  if (topicIds.length === 0) return new Set();
  const { rows } = await sql<{ topic_id: string }>`
    select node_id as topic_id from content.concept_nodes where node_id in (${sql.join(topicIds)}) and retired_in is not null
    union
    select topic_id from content.topic_candidates
      where topic_id in (${sql.join(topicIds)}) and status = 'admitted' and approval = 'rejected'`.execute(db);
  return new Set(rows.map((row) => row.topic_id));
}
