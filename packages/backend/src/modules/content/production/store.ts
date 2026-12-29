import { randomUUID } from 'node:crypto';
import { sql, type Kysely, type Transaction } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { ResearchPage } from '../../../infrastructure/research/public-pages.js';
import type { RoleReceipt } from './types.js';
import { isGeneratedRecipeKey } from '../domain/library/generated.js';
import { takeIsRefused } from '../domain/library/serving.js';
import { MAX_TAKE_NUMBER, MAX_TAKES_PER_RECIPE, SCROLL_PRODUCTION_V4_VERSION } from './topics.js';

/**
 * A job's state as far as the next take is concerned (D-138, D-197): a job whose Scroll the review gate rejected is final for its take like a
 * rejected one, one whose Scroll is still held for review is `held`, because nobody has decided it yet, and one whose Scroll the operator
 * released stays `published`: it may be made again. The query must name the job table `run`.
 */
const jobStateForRegeneration = sql<string>`case
  when run.state = 'published' and exists (
    select 1 from content.revision_reviews review
    where review.asset_id = run.asset_id and review.revision = run.asset_revision and review.state = 'rejected')
    then 'rejected'
  when run.state = 'published' and exists (
    select 1 from content.revision_reviews review
    where review.asset_id = run.asset_id and review.revision = run.asset_revision and review.state = 'held')
    then 'held'
  else run.state end`;

/** The session lock of a recipe's story: whoever makes it or carries it in holds it, so there is one at a time. */
export const storyLockOf = (key: string): string => `content.story:${key}`;

export type CreateJobResult =
  | { readonly kind: 'job'; readonly row: ProductionRow; readonly created: boolean }
  /** A take above 1 may start only after every earlier take was rejected. */
  | { readonly kind: 'take_refused' };

export type ProductionStage = 'research' | 'writer';

export interface ProductionRow {
  readonly id: string;
  /** The recipe key. */
  readonly topic: string;
  readonly policy_version: string;
  /** Which attempt at the recipe at this version this job is (1 to {@link MAX_TAKE_NUMBER}; a refused take keeps its number, D-439). */
  readonly take: number;
  readonly scope_generation: number;
  readonly target_revision: number;
  readonly state: 'research' | 'writer' | 'published' | 'rejected' | 'unknown';
  readonly writer_run_id: string;
  readonly research: readonly ResearchPage[];
  /** The passages the published Scroll rests on; null until it is published. */
  readonly claims: unknown;
  readonly writer_output: unknown;
  readonly outcomes: readonly RoleReceipt[];
  readonly asset_id: string | null;
  readonly asset_revision: number | null;
}
/** The private production store. SQL is parameterised; source material is never logged or returned by a client port. */
export function productionStore(db: Kysely<Database>) {
  return {
    /** The recipe's latest take at the current version. */
    async read(topic: string): Promise<ProductionRow | undefined> {
      return (
        await sql<ProductionRow>`select * from content.scroll_production_runs where topic=${topic} and policy_version=${SCROLL_PRODUCTION_V4_VERSION} order by take desc limit 1`.execute(
          db,
        )
      ).rows[0];
    },
    /** The job that names this run, whichever recipe it is of. */
    async ofWriterRun(tx: Transaction<Database>, runId: string): Promise<ProductionRow | undefined> {
      return (
        await sql<ProductionRow>`select * from content.scroll_production_runs where writer_run_id=${runId}`.execute(tx)
      ).rows[0];
    },
    async lock(tx: Transaction<Database>, id: string): Promise<ProductionRow> {
      const row = (
        await sql<ProductionRow>`select * from content.scroll_production_runs where id=${id} for update`.execute(tx)
      ).rows[0];
      if (!row) throw new Error('PRODUCTION_RUN_MISSING');
      return row;
    },
    /**
     * The job of one take, created if it does not exist. Take 1 always may be; a later take only when
     * every earlier take exists and was rejected (never after an unknown attempt), decided here under the
     * transaction so two senders cannot both start it. A later take may also follow a take whose Scroll an
     * operator released: that is a regeneration (D-197). It never follows a held one. At most three takes count per recipe and version, which is what bounds paid regeneration; a take refused with
     * `asset_conflict` on an asset that is not withdrawn does not count (D-439), keeps its number and is followed by the next one,
     * and no take number passes {@link MAX_TAKE_NUMBER}.
     */
    async create(
      tx: Transaction<Database>,
      topic: string,
      assetId: string,
      generation: number,
      take: number,
    ): Promise<CreateJobResult> {
      const version = SCROLL_PRODUCTION_V4_VERSION;
      // The table holds at most MAX_TAKE_NUMBER takes per recipe and version (a check constraint): a later one is refused here first.
      if (!Number.isInteger(take) || take < 1 || take > MAX_TAKE_NUMBER) return { kind: 'take_refused' };
      const read = async () =>
        (
          await sql<ProductionRow>`select * from content.scroll_production_runs where topic=${topic} and policy_version=${version} and take=${take} for update`.execute(
            tx,
          )
        ).rows[0];
      const existing = await read();
      if (existing) return { kind: 'job', row: existing, created: false };
      if (take > 1) {
        const earlier = (
          await sql<{
            state: string;
            outcomes: readonly { role?: string; kind?: string; code?: string }[];
          }>`select ${jobStateForRegeneration} as state, run.outcomes from content.scroll_production_runs run where run.topic=${topic} and run.policy_version=${version} and run.take<${take}`.execute(
            tx,
          )
        ).rows;
        // A recipe may be taken again after a published take: the new Scroll is held, the served one stays.
        const mayFollow = (state: string) => state === 'rejected' || state === 'published';
        if (earlier.length !== take - 1 || !earlier.every((job) => mayFollow(job.state)))
          return { kind: 'take_refused' };
        // A take refused with `asset_conflict` on an asset that is not withdrawn does not count toward the three (D-439).
        const asset = await sql<{ status: string }>`select status from content.assets where id=${assetId}`.execute(tx);
        const counted = earlier.filter((job) => !takeIsRefused(job, asset.rows[0]?.status));
        if (counted.length >= MAX_TAKES_PER_RECIPE) return { kind: 'take_refused' };
      }
      const inserted =
        await sql<ProductionRow>`insert into content.scroll_production_runs (id,topic,policy_version,take,target_revision,scope_generation,state,writer_run_id) values (${randomUUID()},${topic},${version},${take},(select greatest(coalesce((select revision from content.assets where id=${assetId}),0),coalesce((select max(revision) from content.asset_revisions where asset_id=${assetId}),0))+1),${generation},'research',${randomUUID()}) on conflict (topic,policy_version,take) do nothing returning *`.execute(
          tx,
        );
      if (inserted.rows[0]) {
        // A stored recipe's first job moves it from `checked` to `queued` in the transaction that creates the job (D-412).
        if (isGeneratedRecipeKey(topic))
          await sql`update content.recipes set status='queued', updated_at=now() where key=${topic} and status='checked'`.execute(
            tx,
          );
        return { kind: 'job', row: inserted.rows[0], created: true };
      }
      const raced = await read();
      if (!raced) throw new Error('PRODUCTION_RUN_MISSING');
      return { kind: 'job', row: raced, created: false };
    },
    /**
     * Makes `runId` the job's writer run: the run whose plan was followed, so that the provenance, the receipts and the ledger agree on which run
     * stands for the Scroll. Called in the transaction that stores it.
     */
    async useWriterRun(tx: Transaction<Database>, id: string, runId: string): Promise<void> {
      await sql`update content.scroll_production_runs set writer_run_id=${runId} where id=${id} and state='writer'`.execute(
        tx,
      );
    },
    async research(tx: Transaction<Database>, id: string, pages: readonly ResearchPage[]): Promise<void> {
      await sql`update content.scroll_production_runs set research=${JSON.stringify(pages)}::jsonb,state='writer' where id=${id} and state='research'`.execute(
        tx,
      );
    },
    async finish(
      tx: Transaction<Database>,
      id: string,
      expectedStage: ProductionStage,
      state: 'published' | 'rejected' | 'unknown',
      receipts: readonly RoleReceipt[],
      publication?: { readonly assetId: string; readonly revision: number },
      published?: { readonly authored: unknown; readonly claims: unknown },
    ): Promise<void> {
      const finished = await sql<{
        topic: string;
      }>`update content.scroll_production_runs set state=${state},outcomes=outcomes||${JSON.stringify(receipts)}::jsonb,writer_output=${published === undefined ? null : JSON.stringify(published.authored)}::jsonb,claims=${published === undefined ? null : JSON.stringify(published.claims)}::jsonb,asset_id=${publication?.assetId ?? null},asset_revision=${publication?.revision ?? null},completed_at=now() where id=${id} and state=${expectedStage} returning topic`.execute(
        tx,
      );
      // A stored recipe whose Scroll was stored (held or served) is `produced`, in the transaction that stores it.
      const topic = finished.rows[0]?.topic;
      if (state === 'published' && topic !== undefined && isGeneratedRecipeKey(topic))
        await sql`update content.recipes set status='produced', updated_at=now() where key=${topic} and status in ('checked', 'queued')`.execute(
          tx,
        );
    },
  };
}
