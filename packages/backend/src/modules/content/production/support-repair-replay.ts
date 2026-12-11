import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import { parseDocumentV3 } from '@knowscroll/scroll-model';
import { ScrollProvenanceV3 } from '@knowscroll/scroll-model/internal';
import { stableUuid } from '../../../infrastructure/ids/index.js';
import type { Database } from '../../../infrastructure/postgres/database.js';
import type { ProductionAuthority, WithProductionScope } from '../../../reasoning/public.js';
import { countsOf, type LibrarySentenceResult } from '../domain/library-support.js';
import { libraryEvidenceOf } from './library-support.js';
import { libraryCheckStore, type CheckSubject, type StoredLibraryCheck } from './library-support-store.js';
import { LIBRARY_SUPPORT_V3_CHECK_VERSION, sentencesOfScrollV3 } from './library-support-v3.js';
import { SUPPORT_REPAIR_CHECK_VERSION } from './support-repair-check.js';
import { flaggedOf, withClaimFree } from './support-repair.js';
import { makeSupportRepairStep, type SupportCheckerParts } from './support-repair-step.js';
import { SUPPORT_CHECK_BATCH_SENTENCES, SUPPORT_CHECK_MAX_BATCHES } from './topics.js';
import type { ClosingRun } from './types.js';

/**
 * The replay of the writer stage's support check on stored revisions (`content support-check-replay --assets`, #895, D-484, D-484a): it runs the check a
 * take now meets before it is held on revisions that are already stored (held, released, rejected or served) and says, for each, which sentences it
 * marks. It measures; it repairs, stores, releases, rejects and serves nothing. Its requests are attempts in the production ledger under the check's
 * own role, so they spend the production caps and the checker's daily cap, and `maxRequests` bounds them.
 *
 * Why it prints sentences, where `support-check-replay`'s own output is counts and codes. Its purpose is to be compared, sentence by sentence, with
 * what a careful reader said about the same revisions (the JUDGE files and their reasons), which a count cannot be. The lines are for the operator's
 * terminal, not for an issue. Next to each revision it prints what the library support check (`support-check-v3.…`, D-435) stored for it, if it ran, so one
 * run also answers whether that check had marked the same sentences.
 */

/** The most revisions one replay reads, and the most paid requests it may be allowed to send (a revision costs five or six). */
export const SUPPORT_REPLAY_MAX_REVISIONS = 60;
export const SUPPORT_REPLAY_MAX_REQUESTS = 500;

/** One revision to replay: an asset, and the revision of it, the newest when absent. */
export interface SupportReplayTarget {
  readonly assetId: string;
  readonly revision?: number;
}

/** A sentence a check marked, with where it stands and why. The words are the Scroll's own and the note is the checker's. `unsupported` is what the writer stage sends back; `unclear` is shown for the measure and never sent. */
export interface MarkedSentence {
  readonly n: number;
  readonly part: string;
  readonly field: string;
  readonly outcome: 'unsupported' | 'unclear';
  readonly kind?: string;
  /** For `unclear`: the rule the checker's verdict broke. */
  readonly code?: string;
  readonly text: string;
  /** The checker's short note, for `unsupported`. */
  readonly problem?: string;
}

/** What the library support check had stored for the revision, when it ran. */
export interface ExistingCheck {
  readonly checkerVersion: string;
  readonly state: StoredLibraryCheck['state'];
  readonly code: string | null;
  readonly verdict: StoredLibraryCheck['verdict'];
  readonly sentences: number;
  readonly unsupported: number;
  readonly unclear: number;
  readonly marked: readonly MarkedSentence[];
}

export type ReplayOutcome = 'checked' | 'unchecked' | 'paused' | 'over_cap' | 'not_replayable';

export interface ReplayLine {
  readonly assetId: string;
  readonly revision: number | null;
  /** Where the operator's decision on the revision stands, or `null` for a revision that never went through the review gate (a served one, say). */
  readonly review: 'held' | 'released' | 'rejected' | null;
  readonly outcome: ReplayOutcome;
  /** For an outcome that is not `checked`: why, as a code. */
  readonly code?: string;
  readonly sentences: number;
  readonly supported: number;
  readonly unsupported: number;
  readonly unclear: number;
  readonly noClaim: number;
  /** How many of the `noClaim` sentences code decided claim nothing and did not ask the checker about (a title, a heading, a picture's own words, a signpost). */
  readonly claimFree: number;
  readonly batches: number;
  /** The paid attempts the ledger holds for the revision's check runs. */
  readonly requests: number;
  /** The sentences this check marks `unsupported`, which the writer stage would send back, in reading order. */
  readonly marked: readonly MarkedSentence[];
  /** The sentences whose verdict code could not use (`unclear`): never sent back, shown so the measure can see what the checker's answers were. */
  readonly unclearMarked: readonly MarkedSentence[];
  readonly existing?: ExistingCheck;
}

export type ReplayStop = 'paused' | 'outcome_unknown' | 'scope_refused';
export type ReplayStatus = 'done' | 'partial' | 'stopped';

export interface ReplaySummary {
  readonly checkVersion: string;
  readonly checker: string;
  readonly status: ReplayStatus;
  readonly revisions: number;
  readonly checked: number;
  readonly requestsSent: number;
  readonly maxRequests: number;
  readonly skippedForCap: number;
  readonly stopped: ReplayStop | null;
  readonly sentences: number;
  /** The sentences marked `unsupported` over every checked revision, and how many code did not ask about, and how many were `unclear`. */
  readonly marked: number;
  readonly claimFree: number;
  readonly unclear: number;
  /** The revisions the check marks no sentence of, which a take would have held as written. */
  readonly clean: number;
}

/** What the replay reads of the store: the newest revision of an asset, a stored revision, and the library support check's result for it. Reads only. */
export interface SupportReplayReader {
  readonly newestRevision: (assetId: string) => Promise<number | undefined>;
  readonly subject: (assetId: string, revision: number) => Promise<CheckSubject | undefined>;
  readonly existing: (assetId: string, revision: number) => Promise<StoredLibraryCheck | undefined>;
}

/** The reader over the database. */
export const readerOver = (db: Kysely<Database>): SupportReplayReader => ({
  newestRevision: (assetId) => newestRevisionOf(db, assetId),
  subject: (assetId, revision) => libraryCheckStore.readSubject(db, assetId, revision),
  existing: (assetId, revision) => libraryCheckStore.read(db, assetId, revision, LIBRARY_SUPPORT_V3_CHECK_VERSION),
});

export interface SupportRepairReplayDependencies {
  readonly reader: SupportReplayReader;
  readonly authority: ProductionAuthority;
  readonly withScope: WithProductionScope;
  readonly checker: SupportCheckerParts;
}

const markedWith = (
  results: readonly LibrarySentenceResult[],
  outcomes: readonly LibrarySentenceResult['outcome'][],
): readonly MarkedSentence[] =>
  results
    .filter((result) => outcomes.includes(result.outcome))
    .map((result) => ({
      n: result.n,
      part: result.part,
      field: result.field,
      outcome: result.outcome as 'unsupported' | 'unclear',
      ...(result.kind === undefined ? {} : { kind: result.kind }),
      ...(result.code === undefined ? {} : { code: result.code }),
      text: result.text,
      ...(result.problem === undefined ? {} : { problem: result.problem }),
    }));

/** What this check sends back to the writer: the sentences found `unsupported`. */
const markedOf = (results: readonly LibrarySentenceResult[]): readonly MarkedSentence[] =>
  markedWith(flaggedOf(results), ['unsupported']);

function existingOf(stored: StoredLibraryCheck | undefined): ExistingCheck | undefined {
  if (stored === undefined) return undefined;
  const counts = countsOf(stored.sentences);
  return {
    checkerVersion: stored.checkerVersion,
    state: stored.state,
    code: stored.code,
    verdict: stored.verdict,
    sentences: stored.sentenceCount,
    unsupported: counts.unsupported,
    unclear: counts.unclear,
    // The library check's own marks: it sends nothing back, so its unclear sentences are shown beside its unsupported ones.
    marked: markedWith(stored.sentences, ['unsupported', 'unclear']),
  };
}

/** The newest revision of an asset, or `undefined` when it has none. */
async function newestRevisionOf(db: Kysely<Database>, assetId: string): Promise<number | undefined> {
  const row = await db
    .selectFrom('content.asset_revisions')
    .select((eb) => eb.fn.max('revision').as('revision'))
    .where('asset_id', '=', assetId)
    .executeTakeFirst();
  return row?.revision ?? undefined;
}

/**
 * The replay: for each target in order, reads the stored revision, lists its sentences, and asks the checker about them a batch at a time through the
 * production harness. A revision whose check might pass `maxRequests` is skipped, not started; a spent budget or quota, an attempt of unknown outcome
 * or a revoked production root stops the replay. Every run of a revision is closed when it is done (an attempt of unknown outcome keeps its run open for
 * `reasoning unknown`). Each invocation has runs of its own: a second replay pays again, which is what a measurement of a changed checker wants.
 */
export function makeSupportRepairReplay(deps: SupportRepairReplayDependencies) {
  const step = makeSupportRepairStep({ authority: deps.authority, withScope: deps.withScope, checker: deps.checker });
  /** One replay's runs are its own: a second replay is a new measurement and pays again. */
  const invocation = randomUUID();

  async function close(runs: readonly ClosingRun[]): Promise<'closed' | 'scope_refused'> {
    const closed = await deps.withScope(deps.authority, async (scope) => {
      for (const run of runs) await deps.checker.harness.closeProductionRun(scope, run);
    });
    return closed.kind === 'entered' ? 'closed' : 'scope_refused';
  }

  return async function replay(
    input: { readonly targets: readonly SupportReplayTarget[]; readonly maxRequests: number },
    signal: AbortSignal,
    onLine: (line: ReplayLine) => void,
  ): Promise<ReplaySummary> {
    let requests = 0;
    let skipped = 0;
    let checked = 0;
    let sentenceTotal = 0;
    let markedTotal = 0;
    let claimFreeTotal = 0;
    let unclearTotal = 0;
    let clean = 0;
    let stopped: ReplayStop | null = null;
    const empty = {
      sentences: 0,
      supported: 0,
      unsupported: 0,
      unclear: 0,
      noClaim: 0,
      claimFree: 0,
      batches: 0,
      requests: 0,
      marked: [],
      unclearMarked: [],
    } as const;

    for (const target of input.targets) {
      if (signal.aborted) break;
      const revision = target.revision ?? (await deps.reader.newestRevision(target.assetId));
      const skip = (outcome: ReplayOutcome, code: string, review: ReplayLine['review'] = null): void =>
        onLine({ assetId: target.assetId, revision: revision ?? null, review, outcome, code, ...empty });
      if (revision === undefined) {
        skip('not_replayable', 'revision_missing');
        continue;
      }
      const subject = await deps.reader.subject(target.assetId, revision);
      if (subject === undefined) {
        skip('not_replayable', 'revision_missing');
        continue;
      }
      const document = parseDocumentV3(subject.document);
      const provenance = ScrollProvenanceV3.safeParse(subject.provenance);
      if (document.kind !== 'valid') {
        skip('not_replayable', 'not_a_v3_scroll', subject.review);
        continue;
      }
      if (!provenance.success) {
        skip('not_replayable', 'provenance_unreadable', subject.review);
        continue;
      }
      const evidence = libraryEvidenceOf(provenance.data);
      const read = sentencesOfScrollV3(document.document, evidence);
      if (read.kind === 'refused') {
        skip('not_replayable', read.code, subject.review);
        continue;
      }
      // The sentences code finds claim nothing are not asked about, so a revision costs requests only for the rest.
      const listed = { sentences: withClaimFree(document.document, read.sentences) };
      const asked = listed.sentences.filter((sentence) => sentence.claimFree === undefined).length;
      const batches = Math.ceil(asked / SUPPORT_CHECK_BATCH_SENTENCES);
      // A check needs its batches and may need one more when the harness repairs an unusable reply.
      if (batches <= SUPPORT_CHECK_MAX_BATCHES && requests + batches + 1 > input.maxRequests) {
        skipped += 1;
        skip('over_cap', 'max_requests', subject.review);
        continue;
      }
      const existing = existingOf(await deps.reader.existing(target.assetId, revision));
      const outcome = await step.check({
        jobId: stableUuid(`${invocation}:${target.assetId}:${String(revision)}`),
        draft: 1,
        sentences: listed.sentences,
        passages: evidence.passages,
        maxBatches: SUPPORT_CHECK_MAX_BATCHES,
        signal,
      });
      if (outcome.kind === 'paused') {
        stopped = 'paused';
        skip('paused', outcome.code, subject.review);
        break;
      }
      if (outcome.kind === 'advanced') {
        stopped = 'scope_refused';
        skip('paused', 'run_closed', subject.review);
        break;
      }
      requests += outcome.attempts.length;
      const closed = await close(outcome.runs);
      if (closed === 'scope_refused') {
        stopped = 'scope_refused';
        break;
      }
      if (outcome.kind === 'unchecked') {
        onLine({
          assetId: target.assetId,
          revision,
          review: subject.review,
          outcome: 'unchecked',
          code: outcome.code,
          ...empty,
          sentences: listed.sentences.length,
          batches: outcome.batches,
          requests: outcome.attempts.length,
          ...(existing === undefined ? {} : { existing }),
        });
        if (outcome.code === 'outcome_unknown') {
          stopped = 'outcome_unknown';
          break;
        }
        continue;
      }
      const counts = countsOf(outcome.results);
      const marked = markedOf(outcome.results);
      const unclearMarked = markedWith(outcome.results, ['unclear']);
      const claimFree = outcome.results.filter(
        (result) => result.outcome === 'no_claim' && (result.ground === 'structure' || result.ground === 'signpost'),
      ).length;
      checked += 1;
      sentenceTotal += counts.sentences;
      markedTotal += marked.length;
      claimFreeTotal += claimFree;
      unclearTotal += unclearMarked.length;
      if (marked.length === 0) clean += 1;
      onLine({
        assetId: target.assetId,
        revision,
        review: subject.review,
        outcome: 'checked',
        sentences: counts.sentences,
        supported: counts.supported,
        unsupported: counts.unsupported,
        unclear: counts.unclear,
        noClaim: counts.noClaim,
        claimFree,
        batches: outcome.batches,
        requests: outcome.attempts.length,
        marked,
        unclearMarked,
        ...(existing === undefined ? {} : { existing }),
      });
    }
    return {
      checkVersion: SUPPORT_REPAIR_CHECK_VERSION,
      checker: deps.checker.name,
      status: stopped !== null ? 'stopped' : skipped > 0 ? 'partial' : 'done',
      revisions: input.targets.length,
      checked,
      requestsSent: requests,
      maxRequests: input.maxRequests,
      skippedForCap: skipped,
      stopped,
      sentences: sentenceTotal,
      marked: markedTotal,
      claimFree: claimFreeTotal,
      unclear: unclearTotal,
      clean,
    };
  };
}
