import type { CreateContentRequest } from '@knowscroll/contracts';
import { shortlistTopics } from '../../content/public.js';
import {
  applyClosingRun,
  proposeWhenRecording,
  runToClose,
  startRunOwner,
  type RecordingReasoningHarness,
} from '../../../reasoning/public.js';
import type { PersonalScopeTx } from '../../identity/public.js';
import type { ResolveSupplyJob } from '../events.js';
import { commissionSupply, nextPoll } from './commission.js';
import { catalogueBrief, checkedRevision, inventory, snapshot } from './inventory.js';
import { MATCH_POLICY_VERSION, matchContext, matchRole, matchVerdict, type MatchVerdict } from './match-role.js';
import type { Demand, SupplyPorts } from './ports.js';
import type { RunOwner, StartedRun } from './recording-runs.js';

/** Matches one waiting free-text request to the catalogue. The resolver calls it for a `matching` request. */
export type MatchStep = (job: ResolveSupplyJob, signal: AbortSignal) => Promise<void>;

const formatOf = (command: CreateContentRequest): 'reel' | 'scroll' | 'either' =>
  command.intent.kind === 'topic' ? command.intent.format : 'scroll';

type Authority = Parameters<SupplyPorts['withScope']>[0];

/**
 * The words a waiting request needs matched. `owner` is absent while recording is paused: the match is then refused without a run
 * (D-270). `release` is the catalogue release the request was recorded against: the shortlist is made from it, so every delivery
 * shows the model the same one.
 */
interface Asked {
  readonly text: string;
  readonly owner: RunOwner | undefined;
  readonly release: number | undefined;
}

/** The fields a verdict changes on the request. */
type Decided = Pick<
  Demand,
  'status' | 'decision' | 'reason' | 'brief' | 'workId' | 'content' | 'contentAvailabilityRevision'
>;

/** Reads what the request needs matched, inside the caller's transaction; nothing when it is no longer waiting. */
async function askedOf(
  harness: RecordingReasoningHarness,
  scope: PersonalScopeTx,
  d: Demand | undefined,
): Promise<Asked | undefined> {
  if (d?.status !== 'matching') return undefined;
  const { intent } = d.command;
  if (intent.kind !== 'topic' || intent.subject.kind !== 'text') return undefined;
  return {
    text: intent.subject.text,
    owner: await startRunOwner(harness, scope, d.id),
    release: d.catalogueRelease,
  };
}

/**
 * The shortlist a model is shown for a request: a bounded set of servable topics made by code (D-419) from the person's words and the
 * catalogue release the request was recorded against. The same words and the same release always make the same shortlist, so a
 * redelivery, after any number of releases, sends the exact request the first delivery paid for and a kept answer is checked against
 * the shortlist it was given. A request with no recorded release (made before it was kept) reads the current one.
 */
async function shortlistOf(p: SupplyPorts, release: number | undefined, words: string) {
  const pinned = release === undefined ? undefined : await p.catalogue.release(release);
  return shortlistTopics(pinned ?? (await p.catalogue.current()), words);
}

/**
 * What the verdict does to the request: the fields it changes, decided before the revision advances. A matched free-text ask is
 * then handled as a person's own catalogue ask would have been: Reuse, else Join or Create.
 */
async function decide(p: SupplyPorts, scope: PersonalScopeTx, d: Demand, verdict: MatchVerdict): Promise<Decided> {
  const closed = (reason: NonNullable<Demand['reason']>) =>
    ({ status: 'unavailable', decision: 'refuse', reason }) as const;
  if (verdict.kind === 'no_topic') return closed('unsupported_request');
  if (verdict.kind === 'unavailable') return closed(verdict.reason);
  const brief = catalogueBrief(d.command, verdict.match, formatOf(d.command));
  const found = (await inventory(p, scope, d.command, brief)).ready;
  if (found?.encounter)
    return {
      status: 'ready',
      decision: 'reuse',
      reason: undefined,
      brief,
      content: found.encounter,
      contentAvailabilityRevision: found.availabilityRevision,
    };
  const commissioned = await commissionSupply(p, scope, brief, 'person');
  return commissioned.kind === 'waiting'
    ? { status: 'requested', decision: commissioned.decision, reason: undefined, brief, workId: commissioned.workId }
    : { ...closed(commissioned.reason), brief };
}

/**
 * Free-text asks (E04): a model proposes where the words belong, and code accepts only an exact catalogue member, so the model never
 * invents a topic and never admits content. No place closes the request honestly as unsupported.
 *
 * Authority: a `system` actor for the job's universe and epoch, rechecked under the personal lock in
 * every transaction. Steps: (1) one transaction reads the still-waiting ask; (2) outside any
 * transaction the harness makes one model call (plus at most one repair) on the request's own run;
 * (3) one transaction rechecks the ask is still waiting (a cancel wins), applies the verdict, and
 * closes the run. The person's words go to the provider only through the personal harness, whose
 * protected request bytes are erased with the person.
 * It runs on the recording-aware harness (D-264, D-270), at the generation recording is at when this step starts, and is refused
 * without a model call while recording is paused. A person who paused and resumed gets answers, and a verdict reached before
 * a pause or a Clear is not applied.
 * Failure/retry: the run ID is the request ID, so a redelivery answers from the ledger and never pays
 * twice, and an attempt of unknown outcome is never resent: the request closes as `could_not_prepare`
 * and the run stays open for an operator.
 */
export function makeMatchRequest(p: SupplyPorts, harness: RecordingReasoningHarness): MatchStep {
  return async (job, signal) => {
    const authority = {
      universeId: job.universeId,
      privacyEpoch: job.privacyEpoch,
      actor: { kind: 'system', purpose: 'supply.match' },
    } as const;
    const read = await p.withScope(authority, async (scope) => {
      if (!(await p.ownerActive(scope))) return undefined;
      return askedOf(harness, scope, await p.store.read(scope, job.requestId));
    });
    if (read.kind !== 'entered' || read.value === undefined) return;
    const { text, owner, release } = read.value;
    // The model is shown a bounded shortlist built by code, never the whole catalogue (D-419). Nothing in the catalogue shares a key
    // word with the request: no topic can be chosen, so no call is made.
    const shortlist = await shortlistOf(p, release, text);
    if (shortlist.length === 0)
      return settle(p, harness, authority, job.requestId, undefined, { kind: 'no_topic', end: 'completed' });
    const { outcome, purpose } = await proposeWhenRecording(
      harness,
      owner,
      {
        run: {
          id: job.requestId,
          authority,
          ownerModule: 'supply',
          purpose: 'match-request',
          policyVersion: MATCH_POLICY_VERSION,
        },
        role: matchRole(shortlist),
        context: matchContext(job.requestId, text, shortlist),
        limits: { allowRepair: true },
      },
      signal,
    );
    const verdict = matchVerdict(outcome);
    await settle(p, harness, authority, job.requestId, runToClose(job.requestId, purpose, verdict.end), verdict);
  };
}

/**
 * Applies the verdict and closes its run in one transaction under the recording fence. When the fence no longer holds (the person
 * paused, resumed or cleared, or the request is no longer waiting) nothing of the verdict is applied and the request closes as
 * `could_not_prepare`. A verdict with no run to close is a failure to match, which needs no fence.
 */
async function settle(
  p: SupplyPorts,
  harness: RecordingReasoningHarness,
  authority: Authority,
  requestId: string,
  run: StartedRun | undefined,
  verdict: MatchVerdict,
): Promise<void> {
  const alone = (applied: MatchVerdict) =>
    p.withScope(authority, async (scope) => {
      if (await p.ownerActive(scope)) await applyVerdict(p, scope, requestId, applied);
    });
  if (run === undefined) {
    await alone(verdict);
    return;
  }
  const applied = await applyClosingRun(harness, authority, run, (scope) => applyVerdict(p, scope, requestId, verdict));
  if (applied.kind !== 'applied') await alone({ kind: 'unavailable', reason: 'could_not_prepare' });
}

/** Applies a verdict to the request if it still waits, inside the caller's transaction (a cancel that came meanwhile wins). */
async function applyVerdict(
  p: SupplyPorts,
  scope: PersonalScopeTx,
  requestId: string,
  verdict: MatchVerdict,
): Promise<void> {
  const d = await p.store.read(scope, requestId);
  if (!d || d.status !== 'matching') return;
  const decided = await decide(p, scope, d, verdict);
  const current = await snapshot(p, scope, d);
  const revision = await p.advance(scope);
  const next: Demand = {
    ...d,
    ...decided,
    revision,
    requestRevision: checkedRevision(current.requestRevision + 1),
    updatedAt: p.now().toISOString(),
  };
  await p.store.finish(scope, next);
  if (next.status === 'requested') await p.enqueue(scope, d.id, nextPoll(d, p.now()));
  await p.notify(scope, revision, d.id);
}
