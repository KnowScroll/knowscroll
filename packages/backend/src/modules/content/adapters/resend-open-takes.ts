import { sql, type Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { EnqueueScrollProduction } from '../public.js';
import { STORY_ANSWER_TOKENS, STORY_FAILURES_PER_DAY, STORY_ROLE_ID } from '../production/story-making/story-steps.js';
import { STORY_PRODUCTION_VERSION } from '../production/topics.js';

/** So many are sent in one pass. The queue takes two at a time, and a take that is still in it is not sent twice. */
const TAKES_PER_PASS = 10;
/** After a week something else is wrong with the take, and a person has to look at it. */
const GIVEN_UP_AFTER_DAYS = 7;

/**
 * Sends the stories that stopped on their way again (D-526): one that paused for the budget or the provider, or whose worker died too often. Each
 * goes on with the answers it has. Without this only a person who asks for the same subject, or an operator, would wake it. It sends nothing
 * while the day has no room for a question, because every one would pause again at once. It takes them in any order, so that some that stop every
 * time do not keep the others from being sent.
 */
export function makeResendOpenTakes(deps: {
  readonly db: Kysely<Database>;
  readonly generation: number;
  /** Whether the day still has room for one question of this role. */
  readonly hasRoom: (question: {
    readonly roleId: string;
    readonly tokens: number;
    readonly failuresPerDay: number;
  }) => Promise<boolean>;
  readonly enqueue: EnqueueScrollProduction;
}): () => Promise<number> {
  return async () => {
    const open = await sql<{ recipe: string; take: number }>`
      select topic as recipe, take from content.scroll_production_runs
      where state in ('research', 'writer') and policy_version = ${STORY_PRODUCTION_VERSION}
        and scope_generation = ${deps.generation}
        and created_at > now() - make_interval(days => ${GIVEN_UP_AFTER_DAYS})
      order by random() limit ${TAKES_PER_PASS}`.execute(deps.db);
    if (open.rows.length === 0) return 0;
    const question = { roleId: STORY_ROLE_ID, tokens: STORY_ANSWER_TOKENS, failuresPerDay: STORY_FAILURES_PER_DAY };
    if (!(await deps.hasRoom(question))) return 0;
    let sent = 0;
    for (const { recipe, take } of open.rows) if ((await deps.enqueue(recipe, take)) === 'queued') sent += 1;
    return sent;
  };
}
