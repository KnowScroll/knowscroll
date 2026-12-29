import type { ScrollProductionState } from '../../content/public.js';
import type { PersonalScopeTx } from '../../identity/public.js';
import type { NotCommissionedReason } from '../domain/planned-demand.js';
import type { CanonicalBrief, CommissionOrigin, SupplyPorts, UnavailableReason } from './ports.js';

/** How often a waiter looks again while the production that serves it is unfinished. */
export const WAIT_POLL_MS = 20_000;
/**
 * How long a waiter waits for production before closing as `could_not_prepare`. A writer call takes
 * minutes and operator seeding may queue ahead of a request, but a person should not wait for ever.
 * The shared work carries on and a later request Reuses what it produces.
 */
export const WAIT_LIMIT_MS = 30 * 60_000;

/**
 * How many times a person may ask to try one request again. A retry reopens the same request, so the
 * count bounds the production it can ask for over its life; a person who still has nothing asks
 * differently.
 */
export const MAX_RETRIES = 3;

/** How many asks a person may have open at once; each one is polled by its own jobs until it ends. */
export const MAX_OPEN_REQUESTS = 10;

export type Commission =
  /** The request waits on a shared group, one this transaction started (`create`) or one already running (`join`). */
  | { readonly kind: 'waiting'; readonly workId: string; readonly decision: 'join' | 'create' }
  /**
   * Nothing can produce it: the request closes now with an honest reason. `cause` is the finer answer an operator reads
   * (a cap used up and Create switched off are both `budget_unavailable` to the person).
   */
  | { readonly kind: 'unavailable'; readonly reason: UnavailableReason; readonly cause: NotCommissionedReason };

/**
 * The closed reasons a person may try again. `could_not_prepare`: the work was tried and did not deliver. `no_recipe_left`:
 * nothing was ready and nothing could be started then, which an operator's release of a held Scroll changes (D-138, D-410).
 * `no_production_path` and `budget_unavailable` are not: a retry would meet the same wall.
 */
export const isRetryableReason = (reason: UnavailableReason | undefined): boolean =>
  reason === 'could_not_prepare' || reason === 'no_recipe_left';

/** What the person is told for each cause. */
const REASON_OF_CAUSE: Readonly<Record<NotCommissionedReason, UnavailableReason>> = {
  no_production_path: 'no_production_path',
  cap_reached: 'budget_unavailable',
  create_off: 'budget_unavailable',
  no_recipe_left: 'no_recipe_left',
};

const refused = (cause: NotCommissionedReason): Commission => ({
  kind: 'unavailable',
  reason: REASON_OF_CAUSE[cause],
  cause,
});

const UTC_DAY_MS = 86_400_000;

/**
 * Quartermaster's Join and Create for a brief that Reuse could not serve (blueprint §11, D-037).
 * Join first: an active group for exactly this brief that is still producing already has work behind
 * it, whoever started it. Joining also sends the group's production job again, idempotently (the
 * queue holds one job per recipe, version and take while one is queued or running), so work that a
 * pause, a recipe-version change or a dead letter left without a job resumes instead of leaving the
 * joiner to time out. Otherwise Create: code picks the library recipe that serves the brief, the day's
 * cap for the asker's origin is checked, and the group and the recipe's production job commit with
 * the caller's transaction, so a rollback removes both. The job ID is stable per recipe, version and
 * take, so two groups that choose the same recipe share one job. Only a Scroll can be produced, and
 * only for a catalogue meaning: a Reel, or a variant of an existing explanation, has no production
 * path and closes as `no_production_path`. A cap used up or switched off is `budget_unavailable`, and a
 * brief with no recipe left to make is `no_recipe_left`; none of these is `could_not_prepare`, which says
 * production was tried and did not deliver.
 *
 * A disposable test account never reaches Join or Create: see `SupplyPorts.accountDisposable` (D-413, D-414).
 *
 * `origin` names who asks: a person's own request, or the Planner's demand. Each has its own daily
 * cap, and the Planner's is never above the person's, so the Planner cannot starve an explicit ask.
 *
 * Authority: runs inside the caller's open personal scope. Lock order: the personal root, the owned
 * demand and Content's locks come first; the commissioning lock follows, then the shared group row.
 * No model call or network wait happens here: production runs later in a worker.
 */
export async function commissionSupply(
  p: SupplyPorts,
  scope: PersonalScopeTx,
  brief: CanonicalBrief,
  origin: CommissionOrigin,
  /** The explanation unit the Planner's opportunity aimed at: it only orders the recipes tried, and is kept nowhere (D-410). */
  plannedUnit?: string,
): Promise<Commission> {
  const { subject } = brief;
  if (subject.kind !== 'catalogue' || brief.format === 'reel') return refused('no_production_path');
  // A disposable test account feeds no shared supply (D-413, D-414), by the same Identity port the gap loop reads: Create is
  // off for it, so it neither starts nor joins a shared group, and returning here also keeps it from writing a gap signal.
  // Reuse of admitted content is unaffected, and the person's own demand is recorded as it is whenever Create is off.
  if (await p.accountDisposable(scope)) return refused('create_off');
  // Nobody makes a Scroll here, not one that is under way either: say so now, and do not let the person wait for it.
  if (!p.makesStories) return refused('create_off');
  await p.store.lockCommissioning(scope);
  const running = await p.store.findActiveWork(scope, brief);
  if (running) {
    // Join only work that can still deliver. A group whose production ended has nothing left to
    // wait for, so it is closed and the request starts afresh (another recipe, or an honest refusal).
    const reading = running.recipe === undefined ? undefined : await p.readProduction(scope, running.recipe);
    if (running.recipe !== undefined && reading?.take !== undefined && isComing(reading.state)) {
      await p.enqueueProduction(scope, running.recipe, reading.take);
      return { kind: 'waiting', workId: running.id, decision: 'join' };
    }
    await p.store.closeWork(scope, running.id);
  }
  const cap = p.createDailyCaps[origin];
  if (cap === 0) return refused('create_off');
  const startOfDay = new Date(Math.floor(p.now().getTime() / UTC_DAY_MS) * UTC_DAY_MS);
  // Two kinds of recipe, two caps (D-412). A code recipe counts against the asker's own cap. A stored recipe is growth: it
  // counts only against the growth cap, so it never uses up what a person's ask or the Planner needs, and it is open only
  // while Create is on for this origin (checked above).
  const codeOpen = (await p.store.countCommissionedSince(scope, startOfDay, origin)) < cap;
  const growthOpen = p.growthDailyCap > 0 && (await p.store.countGrowthSince(scope, startOfDay)) < p.growthDailyCap;
  if (!codeOpen && !growthOpen) return refused('cap_reached');
  const choice = await p.chooseRecipe(
    scope,
    {
      topicId: subject.topicId,
      ...(subject.facetId === undefined ? {} : { facetId: subject.facetId }),
    },
    { allow: { code: codeOpen, generated: growthOpen }, ...(plannedUnit === undefined ? {} : { plannedUnit }) },
  );
  if (choice.kind === 'none') {
    const cause = choice.capped === true || !codeOpen ? 'cap_reached' : 'no_recipe_left';
    // Missing content with nothing left to make is a signal for the gap loop: a count of readers, never the ask's words (D-414).
    if (cause === 'no_recipe_left')
      await p.recordGapSignals?.(scope, [
        {
          source: origin === 'person' ? 'ask' : 'planned_demand',
          planet: subject.topicId,
          ...(subject.facetId === undefined ? {} : { facet: subject.facetId }),
        },
      ]);
    return refused(cause);
  }
  const work = await p.store.joinOrCreate(scope, brief, p.newId(), { recipe: choice.recipe, origin });
  if (work.joined) return { kind: 'waiting', workId: work.id, decision: 'join' };
  await p.enqueueProduction(scope, choice.recipe, choice.take);
  return { kind: 'waiting', workId: work.id, decision: 'create' };
}

/** Production that is queued or running will still deliver (a paused or dropped job counts: sending it again resumes it). */
export const isComing = (state: ScrollProductionState) => state === 'not_started' || state === 'running';

/** What decides when a request's current wait began and which wait it is. */
export interface WaitClock {
  readonly createdAt: string;
  /** When the latest retry began; absent until the first retry. */
  readonly waitStartedAt?: string;
  readonly retries?: number;
}

/** When the wait of this request began: its creation, or its latest retry. */
export const waitStartOf = (clock: WaitClock): string => clock.waitStartedAt ?? clock.createdAt;

/**
 * When a waiter looks again, and which slot that is. Slots are fixed offsets from the start of the
 * wait, and the sender makes one job per request, retry and slot, so two deliveries of the same poll
 * schedule the same next one and the chain of polls never forks. A retry starts its own chain.
 */
export function nextPoll(clock: WaitClock, now: Date) {
  const start = Date.parse(waitStartOf(clock));
  const slot = Math.max(1, Math.floor((now.getTime() - start) / WAIT_POLL_MS) + 1);
  return { startAfter: new Date(start + slot * WAIT_POLL_MS), slot, attempt: clock.retries ?? 0 };
}
