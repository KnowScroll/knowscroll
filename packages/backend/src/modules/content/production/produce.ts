import type { Kysely } from 'kysely';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { productionTransactionOf } from '../../../infrastructure/postgres/index.js';
import { withSessionLock } from '../../../infrastructure/postgres/session-lock.js';
import {
  fetchResearchPage,
  STORY_PAGE_CHARACTERS,
  ResearchRefusal,
  type ResearchPage,
} from '../../../infrastructure/research/public-pages.js';
import type {
  ProductionAuthority,
  ProductionReasoningHarness,
  ProductionScopeTx,
  WithProductionScope,
} from '../../../reasoning/public.js';
import { inAdmissionTransaction, makeAdmissionStore } from '../adapters/postgres-store.js';
import { saveStoryPictures, type StoryPictures } from '../adapters/story-pictures.js';
import { readRetiredTopics } from '../adapters/retired-topics.js';
import type { CompileOutcome } from '../application/ports.js';
import { completeWriterPublication } from './publication-topic.js';
import type { ProductionRecipeKey } from '../domain/library/serving.js';
import { subjectOf, type ProductionSubject } from './subject.js';
import { productionStore, type ProductionRow, type ProductionStage } from './store.js';
import type { ClosingRun, ProduceScrollResult, RoleReceipt } from './types.js';
import { makeStoryStage, type StoryArmDependencies, type StoryStageOperations } from './story-making/story-stage.js';
import { STORY_REQUEST_BOUND } from './topics.js';

/** The receipt code a job records when its Scroll was stored: it is held for the operator review gate, and served to nobody before (D-138). */
const HELD_FOR_REVIEW_CODE = 'held_for_review';

export interface ProduceScrollDependencies {
  readonly db: Kysely<Database>;
  readonly authority: ProductionAuthority;
  readonly withScope: WithProductionScope;
  readonly harness: ProductionReasoningHarness;
  /** What makes a story (D-526). Absent where the world gives it no budget; a take asked for there is refused. */
  readonly story?: StoryArmDependencies;
  /** Reads one page and keeps at most `characters` of its text. */
  readonly research?: (url: string, characters: number) => Promise<ResearchPage>;
}

const TERMINAL_STATES: readonly ProductionRow['state'][] = ['published', 'rejected', 'unknown'];

/**
 * The code a take ends with when its recipe's topic was turned down (retired in the catalogue, or rejected by the owner) before the take
 * began its research: the recipe was queued while the topic was still alive. Nothing is researched and no model is asked (D-482).
 */
const TOPIC_RETIRED = 'topic_retired';

/**
 * Research failures that say nothing about the recipe: the network, a slow or erroring host. They leave
 * the job at its research stage to be tried again; every other refusal is a verdict on the sources.
 */
const TRANSIENT_RESEARCH_REFUSALS: ReadonlySet<string> = new Set([
  'dns_timeout',
  'request_timeout',
  'network_failed',
  'http_refused',
]);

function summary(row: ProductionRow): ProduceScrollResult {
  return {
    take: row.take,
    outcome: TERMINAL_STATES.includes(row.state) ? (row.state as 'published' | 'rejected' | 'unknown') : 'in_progress',
    requestBound: STORY_REQUEST_BOUND,
    runId: row.id,
    ...(row.asset_id === null ? {} : { assetId: row.asset_id, revision: row.asset_revision ?? undefined }),
    attempts: row.outcomes,
  };
}

/**
 * Produce one versioned, nonpersonal Scroll: reserve one job per recipe, version and take, freeze public research, tell and stage the story, and
 * atomically close and apply the publication under the production root. No network or model wait holds a transaction. A repeated command reports
 * the prior terminal outcome; `resume` continues the same frozen job and harness ledger after a crash. A rejected job is final for its take, but
 * take 2 (then 3) may start once every earlier take was rejected or its Scroll was released (regeneration, D-197): a new business run, so nothing
 * is resent, and never after an unknown attempt. Unknown attempts halt: they are never resent. Scope revocation prevents applying even a valid
 * answer.
 */
export function makeProduceScroll(deps: ProduceScrollDependencies) {
  const store = productionStore(deps.db);
  const admission = makeAdmissionStore(deps.db);
  const scopeRefused = (runId?: string): ProduceScrollResult => ({
    outcome: 'scope_refused',
    requestBound: STORY_REQUEST_BOUND,
    ...(runId === undefined ? {} : { runId }),
  });

  /** The job as it stands now, for a delivery that finds its stage already advanced. */
  async function replayCurrent(row: ProductionRow): Promise<ProduceScrollResult> {
    const current = await deps.withScope(deps.authority, (scope) => store.lock(productionTransactionOf(scope), row.id));
    return current.kind === 'entered' ? summary(current.value) : scopeRefused(row.id);
  }

  /** Closes the reasoning runs a job used, in the transaction that ends it. */
  async function closeRuns(scope: ProductionScopeTx, runs: readonly ClosingRun[]): Promise<void> {
    for (const run of runs) await deps.harness.closeProductionRun(scope, run);
  }

  /**
   * Ends the job in a terminal state. A delivery owns only the stage it executed: if another
   * delivery already advanced the job, this reports the job as it is instead of rejecting it.
   */
  async function end(
    row: ProductionRow,
    expectedStage: ProductionStage,
    state: 'rejected' | 'unknown',
    codes: readonly string[],
    receipts: readonly RoleReceipt[],
    runs: readonly ClosingRun[] = [],
  ): Promise<ProduceScrollResult> {
    const closed = await deps.withScope(deps.authority, async (scope) => {
      const tx = productionTransactionOf(scope);
      const current = await store.lock(tx, row.id);
      if (current.state !== expectedStage) return summary(current);
      // An attempt of unknown outcome keeps its run open, so nothing resends it.
      if (state !== 'unknown') await closeRuns(scope, runs);
      await store.finish(tx, row.id, expectedStage, state, [
        ...receipts,
        ...codes.slice(0, 32).map((code) => ({ role: 'checks' as const, kind: state, code })),
      ]);
      return { ...summary(await store.lock(tx, row.id)), codes };
    });
    return closed.kind === 'entered' ? closed.value : scopeRefused(row.id);
  }

  /**
   * Whether the recipe's asset exists and is withdrawn or is not a Scroll, so that `publish` would refuse the take as `asset_conflict`
   * (#800, D-439). One plain read with no lock and no transaction held: it only saves the paid requests of a take that cannot publish.
   * The asset can change while the writer runs, so `publish` still decides under the asset's lock. An asset that does not exist yet
   * is not a conflict.
   */
  async function assetRefusesTake(assetId: string): Promise<boolean> {
    const asset = await deps.db
      .selectFrom('content.assets')
      .select(['kind', 'status'])
      .where('id', '=', assetId)
      .executeTakeFirst();
    return asset !== undefined && (asset.kind !== 'scroll' || asset.status === 'withdrawn');
  }

  /** Fetches the subject's public pages (no lock held) and freezes them on the job. */
  async function freezeResearch(
    subject: ProductionSubject,
    row: ProductionRow,
  ): Promise<{ readonly pages: readonly ResearchPage[]; readonly row: ProductionRow } | ProduceScrollResult> {
    let pages: readonly ResearchPage[];
    try {
      const read = deps.research ?? ((url, characters) => fetchResearchPage(url, undefined, undefined, characters));
      pages = await Promise.all(subject.pages.map((url) => read(url, STORY_PAGE_CHARACTERS)));
    } catch (error) {
      const refusal = error instanceof ResearchRefusal ? error : undefined;
      // A take is spent only on a verdict about the sources or the answer, never on a blip.
      if (refusal === undefined || TRANSIENT_RESEARCH_REFUSALS.has(refusal.code)) {
        // Another delivery may have frozen the research and moved on while this one waited on the network.
        const current = await deps.withScope(deps.authority, (scope) =>
          store.lock(productionTransactionOf(scope), row.id),
        );
        if (current.kind !== 'entered') return scopeRefused(row.id);
        if (current.value.state !== 'research') return summary(current.value);
        return {
          outcome: 'retry_later',
          requestBound: STORY_REQUEST_BOUND,
          runId: row.id,
          take: row.take,
          codes: [refusal?.code ?? 'research_failed'],
        };
      }
      return end(row, 'research', 'rejected', [refusal.code], []);
    }
    const frozen = await deps.withScope(deps.authority, async (scope) => {
      const tx = productionTransactionOf(scope);
      const current = await store.lock(tx, row.id);
      if (current.state !== 'research') return { row: current, advanced: true };
      await store.research(tx, row.id, pages);
      return { row: await store.lock(tx, row.id), advanced: false };
    });
    if (frozen.kind !== 'entered') return scopeRefused(row.id);
    return frozen.value.advanced
      ? summary(frozen.value.row)
      : { pages: frozen.value.row.research, row: frozen.value.row };
  }

  /**
   * Stores the revision, its provenance and the topic projection, and closes the runs the job used, in one
   * transaction. `writerRunId` is the run whose plan was followed (a plan that had to be mended is a later run than the
   * first); the job names it from here on.
   */
  async function publish(
    subject: ProductionSubject,
    row: ProductionRow,
    receipts: readonly RoleReceipt[],
    authored: unknown,
    compiled: Extract<CompileOutcome, { kind: 'compiled' }>,
    writerRunId: string,
    alsoClose: readonly ClosingRun[],
    pictures?: StoryPictures,
  ): Promise<ProduceScrollResult> {
    const applied = await deps.withScope(deps.authority, async (scope) => {
      const tx = productionTransactionOf(scope);
      const current = await store.lock(tx, row.id);
      if (current.state !== 'writer') return false;
      return inAdmissionTransaction(tx, async (admissionTx) => {
        const asset = await admission.lockAsset(admissionTx, subject.identity.assetId);
        const revisionConflict =
          (asset.kind === 'absent' && row.target_revision !== 1) ||
          (asset.kind === 'present' &&
            (asset.assetKind !== 'scroll' ||
              asset.status === 'withdrawn' ||
              asset.latestRevision !== row.target_revision - 1));
        if (revisionConflict) {
          await closeRuns(scope, [{ runId: writerRunId, state: 'failed' }, ...alsoClose]);
          await store.finish(tx, row.id, 'writer', 'rejected', [
            ...receipts,
            { role: 'checks', kind: 'rejected', code: 'asset_conflict' },
          ]);
          return false;
        }
        return completeWriterPublication(
          scope,
          deps.harness,
          row.id,
          writerRunId,
          async () => {
            // The job names the run only now that publication has completed.
            if (writerRunId !== current.writer_run_id) await store.useWriterRun(tx, row.id, writerRunId);
            await closeRuns(scope, alsoClose);
            await admission.storeRevision(admissionTx, {
              assetId: subject.identity.assetId,
              revision: row.target_revision,
              provenanceKind: 'generated',
              compiled,
              createsAsset: asset.kind === 'absent',
              held: true,
            });
            if (pictures !== undefined)
              await saveStoryPictures(
                tx,
                { assetId: subject.identity.assetId, revision: row.target_revision },
                pictures,
              );
            await store.finish(
              tx,
              row.id,
              'writer',
              'published',
              [...receipts, { role: 'checks', kind: 'published', code: HELD_FOR_REVIEW_CODE }],
              { assetId: subject.identity.assetId, revision: row.target_revision },
              { authored, claims: compiled.provenance['claims'] },
            );
          },
          current.writer_run_id,
        );
      });
    });
    if (applied.kind !== 'entered') return scopeRefused(row.id);
    const final = await store.read(subject.key);
    if (final === undefined)
      return { outcome: 'in_progress', requestBound: STORY_REQUEST_BOUND, runId: row.id };
    return applied.value ? { ...summary(final), held: true } : summary(final);
  }

  const stageOps: StoryStageOperations = {
    replayCurrent,
    end: (row, state, codes, receipts, closing) => end(row, 'writer', state, codes, receipts, closing),
    publish,
  };
  const writeStory = deps.story === undefined ? undefined : makeStoryStage(deps, deps.story, stageOps);

  /** Runs a subject's job from reserving its take to the end of the writer stage. */
  async function runJob(
    subject: ProductionSubject,
    key: ProductionRecipeKey,
    signal: AbortSignal,
    resume: boolean,
    take: number,
  ): Promise<ProduceScrollResult> {
    const reserved = await deps.withScope(deps.authority, (scope) =>
      store.create(productionTransactionOf(scope), key, subject.identity.assetId, deps.authority.generation, take),
    );
    if (reserved.kind !== 'entered') return scopeRefused();
    if (reserved.value.kind === 'take_refused')
      return { outcome: 'take_refused', requestBound: STORY_REQUEST_BOUND, take };
    const { created } = reserved.value;
    let { row } = reserved.value;
    if (!created && (!resume || TERMINAL_STATES.includes(row.state))) return summary(row);
    if (row.scope_generation !== deps.authority.generation) return scopeRefused(row.id);
    let pages: readonly ResearchPage[] = row.research;
    if (row.state === 'research') {
      // A recipe queued before its topic was turned down ends before any research and any request (D-482).
      if ((await readRetiredTopics(deps.db, [subject.topicId])).has(subject.topicId))
        return end(row, 'research', 'rejected', [TOPIC_RETIRED], []);
      // A take of an asset that `publish` would refuse is ended before the research and the writer send anything (#800, D-439).
      if (await assetRefusesTake(subject.identity.assetId))
        return end(row, 'research', 'rejected', ['asset_conflict'], []);
      const frozen = await freezeResearch(subject, row);
      if ('outcome' in frozen) return frozen;
      ({ row, pages } = frozen);
    }
    if (row.state !== 'writer') return summary(row);
    // A process that makes no stories never runs a job: the job ends nothing and is resumed where they are made.
    if (writeStory === undefined) throw new Error('SCROLL_WRITER_ARM_UNAVAILABLE');
    return writeStory(subject, row, pages, signal);
  }

  return async (
    key: ProductionRecipeKey,
    dryRun: boolean,
    signal: AbortSignal,
    resume = false,
    take = 1,
  ): Promise<ProduceScrollResult> => {
    const requestBound = STORY_REQUEST_BOUND;
    if (dryRun) return { outcome: 'dry_run', requestBound };
    const subject = await subjectOf(deps.db, key);
    if (subject === undefined) return { outcome: 'unknown_recipe', requestBound };
    if (deps.story === undefined) return { outcome: 'plan_refused', requestBound, codes: ['writer_arm_unavailable'] };
    // One story of a recipe at a time, whoever started it: a second delivery, or a person in a shell, would read a question that is still being
    // answered as one whose answer was lost, and end the job.
    const result = await withSessionLock(deps.db, `content.story:${key}`, () =>
      runJob(subject, key, signal, resume, take),
    );
    return { ...(result ?? { outcome: 'in_progress' }), requestBound };
  };
}
