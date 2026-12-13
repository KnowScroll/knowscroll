import { sql, type Kysely, type Transaction } from 'kysely';
import { z } from 'zod';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { RecipeFacts } from '../domain/regeneration-estimate.js';
import { LIBRARY_SUPPORT_V3_CHECK_VERSION } from '../production/library-support-v3.js';
import { isSentAttempt } from '../production/publication-topic.js';
import {
  SCROLL_PRODUCTION_V3_FIFTH_VERSION,
  SCROLL_PRODUCTION_V3_EIGHTH_VERSION,
  SCROLL_PRODUCTION_V3_FIRST_VERSION,
  SCROLL_PRODUCTION_V3_FOURTH_VERSION,
  SCROLL_PRODUCTION_V3_SECOND_VERSION,
  SCROLL_PRODUCTION_V3_SEVENTH_VERSION,
  SCROLL_PRODUCTION_V3_SIXTH_VERSION,
  SCROLL_PRODUCTION_V3_THIRD_VERSION,
  SCROLL_PRODUCTION_V3_VERSION,
} from '../production/topics.js';

type Queryable = Kysely<Database> | Transaction<Database>;

/** The MiniMax writer's document v3 versions: the jobs whose attempts say what a take of this recipe sends. The Sonnet arm's version is not one. */
const MINIMAX_V3_VERSIONS = [
  SCROLL_PRODUCTION_V3_FIRST_VERSION,
  SCROLL_PRODUCTION_V3_SECOND_VERSION,
  SCROLL_PRODUCTION_V3_THIRD_VERSION,
  SCROLL_PRODUCTION_V3_FOURTH_VERSION,
  SCROLL_PRODUCTION_V3_FIFTH_VERSION,
  SCROLL_PRODUCTION_V3_SIXTH_VERSION,
  SCROLL_PRODUCTION_V3_SEVENTH_VERSION,
  SCROLL_PRODUCTION_V3_EIGHTH_VERSION,
  SCROLL_PRODUCTION_V3_VERSION,
];

const count = z.number().int().min(0).nullable().optional();
/** The part of a writer receipt the estimate reads: each attempt's state and reported counts. Anything else in the receipt is ignored. */
const WriterReceipt = z.looseObject({
  role: z.literal('writer'),
  attempts: z
    .array(
      z.looseObject({
        state: z.string(),
        usage: z.looseObject({ inputTokens: count, outputTokens: count }).optional(),
      }),
    )
    .optional(),
});

interface JobRow {
  readonly topic: string;
  readonly asset_id: string | null;
  readonly asset_revision: number | null;
  readonly outcomes: unknown;
  readonly research_chars: string | number | null;
}

/**
 * The facts the Sonnet rewrite's estimate rests on, for each named recipe: the sent attempts and reported tokens of the MiniMax take that
 * wrote its served Scroll, the characters of research that take read, and the paid requests of the support check of that revision
 * (`content.library_support_checks`). Read-only, shared tables, nothing written and no model. A recipe with no published MiniMax take
 * has no facts (the estimate then says it used its default). Never reads text of a Scroll, a prompt or an answer: counts only.
 */
export async function readRegenerationFacts(
  db: Queryable,
  recipes: readonly string[],
): Promise<readonly RecipeFacts[]> {
  if (recipes.length === 0) return [];
  const jobs = (
    await sql<JobRow>`select distinct on (run.topic) run.topic, run.asset_id, run.asset_revision, run.outcomes,
        (select coalesce(sum(length(passage ->> 'text')), 0)
           from jsonb_array_elements(run.research) page,
                jsonb_array_elements(coalesce(page -> 'passages', '[]'::jsonb)) passage) as research_chars
      from content.scroll_production_runs run
      where run.topic in (${sql.join(recipes)})
        and run.policy_version in (${sql.join(MINIMAX_V3_VERSIONS)})
        and run.state = 'published'
      order by run.topic, run.completed_at desc nulls last, run.take desc`.execute(db)
  ).rows;
  const checks = new Map<string, number>();
  const withAsset = jobs.filter((job) => job.asset_id !== null && job.asset_revision !== null);
  if (withAsset.length > 0) {
    const rows = (
      await sql<{ asset_id: string; revision: number; requests: number }>`
        select asset_id, revision, requests from content.library_support_checks
        where checker_version = ${LIBRARY_SUPPORT_V3_CHECK_VERSION}
          and (asset_id, revision) in (${sql.join(withAsset.map((job) => sql`(${job.asset_id}::uuid, ${job.asset_revision})`))})`.execute(
        db,
      )
    ).rows;
    for (const row of rows) checks.set(`${row.asset_id}:${String(row.revision)}`, row.requests);
  }
  const byRecipe = new Map(jobs.map((job) => [job.topic, job]));
  return recipes.map((recipe): RecipeFacts => {
    const job = byRecipe.get(recipe);
    if (job === undefined) return { recipe };
    const receipt = z.array(z.unknown()).safeParse(job.outcomes);
    const writer = receipt.success
      ? receipt.data.map((entry) => WriterReceipt.safeParse(entry)).find((parsed) => parsed.success)?.data
      : undefined;
    const sent = (writer?.attempts ?? []).filter(isSentAttempt);
    const researchChars = Number(job.research_chars ?? 0);
    const checkerRequests = checks.get(`${job.asset_id ?? ''}:${String(job.asset_revision ?? 0)}`);
    return {
      recipe,
      ...(sent.length === 0
        ? {}
        : {
            attempts: sent.map((attempt) => ({
              inputTokens: attempt.usage?.inputTokens ?? null,
              outputTokens: attempt.usage?.outputTokens ?? null,
            })),
          }),
      ...(researchChars > 0 ? { researchChars } : {}),
      ...(checkerRequests === undefined ? {} : { checkerRequests }),
    };
  });
}

/**
 * The keys of every recipe whose Scroll is served as a document v3: the library plan's code recipes (by the caller's standing) are chosen
 * by the caller; this adds the stored recipes the database holds as `produced`. `content regenerate --only all-published` uses both.
 */
export async function readProducedStoredRecipeKeys(db: Queryable): Promise<readonly string[]> {
  const { rows } = await sql<{
    key: string;
  }>`select key from content.recipes where status = 'produced' order by key`.execute(db);
  return rows.map((row) => row.key);
}
