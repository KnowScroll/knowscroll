import { sql, type Transaction } from 'kysely';
import { z } from 'zod';
import { MINIMAX_MODELS } from '../../../infrastructure/config/index.js';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { productionTransactionOf } from '../../../infrastructure/postgres/index.js';
import type {
  ProductionAttemptAccounting,
  ProductionReasoningHarness,
  ProductionScopeTx,
} from '../../../reasoning/public.js';
import { placeByRecipe, readStoredPublication, type StoredPublication, type StoringJob } from './publication-record.js';
import { SCROLL_PRODUCTION_V4_VERSION } from './topics.js';
import { STORY_PLAN_VERSION } from './story/index.js';

const ATTRIBUTION_VERSION = 'published-scroll-brief-taxonomy.v1';
/** The one question the run of the plan sent, with its answer (`primary.2` is a second try after one that sent nothing). An attempt of any other provider or model never proves a lineage. */
const AttemptIdentity = z.object({
  attemptId: z.uuid(),
  step: z.string().regex(/^primary(\.[1-9])?$/),
  state: z.enum(['succeeded', 'reconciled']),
  provider: z.literal('minimax'),
  model: z.enum(MINIMAX_MODELS),
});
/** The writer receipt records every attempt of the run, including those that sent nothing. */
const WriterReceipt = z.object({
  role: z.literal('writer'),
  kind: z.literal('proposed'),
  attemptId: z.uuid(),
  attempts: z.array(z.looseObject({ attemptId: z.uuid(), state: z.string() })).min(1),
});

/**
 * Attempts that never reached the provider (a spent quota, a paused job) cost nothing and have no
 * say over the answer: they are left out of the lineage a published Scroll must prove.
 */
export function isSentAttempt(attempt: { readonly state: string }): boolean {
  return attempt.state !== 'reserved' && attempt.state !== 'not_sent';
}

type PlanRun = Extract<StoredPublication['production'], { kind: 'model' }>['steps'][number];

/** A story is made in many runs. The one the job names is its plan's, and the plan is the first step of the record. */
function planOf({ production }: StoredPublication, writerRunId: string): PlanRun | undefined {
  if (production.kind !== 'model' || production.runId !== writerRunId) return undefined;
  const [plan] = production.steps;
  return plan?.version === STORY_PLAN_VERSION ? plan : undefined;
}

/** The job's single writer receipt names exactly the sent attempt the harness accounted, and so does the record of the Scroll. */
function matchesWriterAttempt(
  outcomes: unknown,
  attempts: readonly ProductionAttemptAccounting[],
  production: PlanRun,
): boolean {
  const one = z.tuple([AttemptIdentity]);
  const sent = one.safeParse(attempts.filter(isSentAttempt)).data;
  const receipts = z.array(z.unknown()).safeParse(outcomes).data ?? [];
  const writers = receipts.filter((outcome) => z.object({ role: z.literal('writer') }).safeParse(outcome).success);
  const receipt = WriterReceipt.safeParse(writers[0]).data;
  const recorded = one.safeParse(receipt?.attempts.filter(isSentAttempt)).data;
  if (sent === undefined || receipt === undefined || recorded === undefined || writers.length !== 1) return false;
  const [{ attemptId, model }] = sent;
  return (
    attemptId === production.attemptId &&
    attemptId === receipt.attemptId &&
    model === production.model &&
    JSON.stringify(recorded) === JSON.stringify(sent)
  );
}

/**
 * Missing, foreign or fixture lineage yields `undefined` and the revision stays without attribution:
 * attribution never borrows authority from an explanation ID.
 */
async function verifyPublication(
  tx: Transaction<Database>,
  job: StoringJob,
  attempts: readonly ProductionAttemptAccounting[],
): Promise<StoredPublication | undefined> {
  const stored = await readStoredPublication(tx, job);
  const plan = stored === undefined ? undefined : planOf(stored, job.writerRunId);
  if (stored === undefined || plan === undefined || !matchesWriterAttempt(stored.outcomes, attempts, plan))
    return undefined;
  return stored;
}

/** Adds a code-only receipt to the job so the operator can see why a published Scroll lacks metadata. */
async function recordGap(tx: Transaction<Database>, jobId: string, code: string): Promise<void> {
  const receipt = { role: 'checks', kind: 'published', code };
  await sql`update content.scroll_production_runs set outcomes=outcomes||${JSON.stringify([receipt])}::jsonb where id=${jobId}`.execute(
    tx,
  );
}

/**
 * Unexported: attribution and coverage have no generic admission/read/backfill API. For a story made here, only a newly
 * closed writer in completeWriterPublication below reaches this function, after the exact job is
 * published, and everything it writes shares that transaction. A Scroll that cannot be attributed
 * still publishes; the job's outcomes record `attribution_unverified` or `attribution_conflict`.
 */
async function projectNewPublication(
  tx: Transaction<Database>,
  job: StoringJob,
  attempts: readonly ProductionAttemptAccounting[],
): Promise<void> {
  const publication = await verifyPublication(tx, job, attempts);
  const gap =
    publication === undefined ? 'attribution_unverified' : await placeByRecipe(tx, publication, ATTRIBUTION_VERSION);
  if (gap !== undefined) await recordGap(tx, job.id, gap);
}

/**
 * Private producer completion path, not an attribution port. Requires the live production scope,
 * locked writer-stage job and actual successful harness closure. Publication, topic attribution and
 * coverage share that transaction: any failure rolls the closure and domain writes back together. No
 * network, arbitrary reasoning SQL, caller-supplied closure proof or historical reconciliation.
 *
 * `writerRunId` is the run whose answer is stored. The job names it once `publish` has run. Until then it
 * names `namedRunId`, which differs when the plan that was followed had to be mended in a later run: the caller
 * changes the name inside `publish`, so a refusal here (it returns false) leaves the job exactly as it was.
 */
export async function completeWriterPublication(
  scope: ProductionScopeTx,
  harness: ProductionReasoningHarness,
  jobId: string,
  writerRunId: string,
  publish: () => Promise<void>,
  namedRunId: string = writerRunId,
): Promise<boolean> {
  const tx = productionTransactionOf(scope);
  const job = await tx
    .selectFrom('content.scroll_production_runs')
    .select('id')
    .where('id', '=', jobId)
    .where('state', '=', 'writer')
    .where('policy_version', '=', SCROLL_PRODUCTION_V4_VERSION)
    .where('scope_generation', '=', scope.authority.generation)
    .where('writer_run_id', '=', namedRunId)
    .forUpdate()
    .executeTakeFirst();
  if (job === undefined) return false;
  const accounting = await harness.readProductionRunAccounting(scope, writerRunId);
  if (accounting.kind !== 'accounted') return false;
  if ((await harness.closeProductionRun(scope, { runId: writerRunId, state: 'completed' })) !== 'closed') return false;
  await publish();
  const { generation } = scope.authority;
  await projectNewPublication(tx, { id: jobId, writerRunId, generation }, accounting.attempts);
  return true;
}
