import type { Kysely } from 'kysely';
import {
  SCROLL_DOCUMENT_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V2_SCHEMA_VERSION,
  SCROLL_DOCUMENT_V3_SCHEMA_VERSION,
  SCROLL_SCHEMA,
} from '@knowscroll/scroll-model';
import { ScrollProvenanceV2, ScrollProvenanceV3 } from '@knowscroll/scroll-model/internal';
import type { Database } from '../../../infrastructure/postgres/database.js';
import { productionTransactionOf } from '../../../infrastructure/postgres/index.js';
import type {
  ProductionAuthority,
  ProductionReasoningHarness,
  WithProductionScope,
} from '../../../reasoning/public.js';
import { readStoredScroll } from '../adapters/stored-scroll.js';
import { LIBRARY_SUPPORT_POLICY, countsOf, decideRevision, type SupportPolicy } from '../domain/library-support.js';
import {
  LIBRARY_SUPPORT_BATCH_SENTENCES,
  LIBRARY_SUPPORT_CHECK_VERSION,
  LIBRARY_SUPPORT_MAX_BATCHES,
  LIBRARY_SUPPORT_REQUEST_BOUND,
  libraryEvidenceOf,
  sentencesOfScroll,
  type LibraryEvidence,
  type LibrarySentences,
} from './library-support.js';
import {
  FINAL_PROVIDER_CODE,
  LIBRARY_SUPPORT_MAX_ROUNDS,
  RETRYABLE_CODE,
  libraryCheckStore,
  type StoredLibraryCheck,
} from './library-support-store.js';
import { makeLibrarySupportStep } from './library-support-step.js';
import {
  LIBRARY_SUPPORT_V3_CHECK_VERSION,
  LIBRARY_SUPPORT_V3_BATCH_SENTENCES,
  sentencesOfScrollV3,
} from './library-support-v3.js';
import { makeLibrarySupportStepV3 } from './library-support-v3-step.js';
import type { ClosingRun } from './types.js';

export interface CheckLibrarySupportDependencies {
  readonly db: Kysely<Database>;
  readonly authority: ProductionAuthority;
  readonly withScope: WithProductionScope;
  readonly harness: ProductionReasoningHarness;
  /** The policy that turns sentence results into the revision's verdict; the library's first policy by default. */
  readonly policy?: SupportPolicy;
}

export interface CheckLibrarySupportInput {
  readonly assetId: string;
  readonly revision: number;
  readonly signal: AbortSignal;
  /**
   * The most paid requests this call may send. A check needs its batches and may need one more when the harness repairs an
   * unusable reply; when that would pass the cap, nothing is sent (`over_cap`). Without it the check is bounded only by
   * `LIBRARY_SUPPORT_REQUEST_BOUND`.
   */
  readonly requestCap?: number;
  /**
   * The checker version the caller meant (a queue job names it). A revision whose document is read by another version is not checked
   * (`other_checker_version`), so a job sent for one checker never runs under the other.
   */
  readonly checkerVersion?: string;
}

/** What one run of the check came to. */
export type CheckLibrarySupportResult =
  /**
   * Nothing was asked and nothing was written: the revision is not stored, did not go through the review gate (a made-to-order revision never
   * does, and must never be stored in the shared table), is not a v2 or v3 Scroll, or is read by another checker version than the caller meant.
   */
  | {
      readonly kind: 'not_found';
      readonly reason: 'revision_missing' | 'not_under_review' | 'not_a_v2_or_v3_scroll' | 'other_checker_version';
    }
  /** A result of this checker version was already stored, so nothing was asked. */
  | { readonly kind: 'reused'; readonly check: StoredLibraryCheck }
  /** This run stored a result: checked, or unchecked with a code. `requests` are the paid requests this run added (the stored result holds the total over every round). */
  | { readonly kind: 'stored'; readonly check: StoredLibraryCheck; readonly requests: number }
  /** A daily budget or the provider's quota is used up: nothing more was sent, nothing was stored and a later run resumes the check. */
  | { readonly kind: 'paused'; readonly code: string }
  /** The check would pass `requestCap`: nothing was sent. */
  | { readonly kind: 'over_cap'; readonly needed: number }
  /** The production root is disabled or its generation changed: nothing was stored. */
  | { readonly kind: 'scope_refused' };

/**
 * Whether a check that ended on a conclusive provider failure is tried again: while rounds are left (at most three) and while every request
 * the revision could still need fits its bound of `LIBRARY_SUPPORT_REQUEST_BOUND` in all. `requests` is the total paid so far, over every round;
 * the batch that failed and those after it have still to be asked, and the harness may yet repair one reply, so one more is kept back.
 */
export function mayTryAgain(facts: {
  readonly round: number;
  readonly requests: number;
  readonly batches: number;
  readonly failedBatch: number;
}): boolean {
  return (
    facts.round < LIBRARY_SUPPORT_MAX_ROUNDS &&
    facts.requests + (facts.batches - facts.failedBatch) + 1 <= LIBRARY_SUPPORT_REQUEST_BOUND
  );
}

/** Whether a stored result ends the check of its revision: a conclusive provider failure with rounds left is tried again. */
const isFinal = (check: StoredLibraryCheck): boolean =>
  !(check.state === 'unchecked' && check.code === RETRYABLE_CODE && check.round < LIBRARY_SUPPORT_MAX_ROUNDS);

/**
 * The support check of one stored library Scroll revision (D-415, D-435): reads the revision and its private provenance, lists the sentences a
 * reader sees with the passages each rests on (a document v2's or a document v3's, each under its own checker version, so a v2 result stands), asks the checker a batch at a time through the production harness, and stores what became
 * of every sentence with the revision's verdict, which code decides from them under a policy. The same use case runs for the worker's job
 * and for the operator's replay.
 *
 * It releases, rejects and serves nothing and reads nothing a person made: shared content only, under the production root.
 *
 * Reliability. Every request is an attempt in the ledger, so a redelivery of the same job asks the ledger for answers it already holds and
 * pays for nothing twice; an attempt of unknown outcome is never resent (the check ends `unchecked`, `outcome_unknown`, and its run stays open
 * for an operator to reconcile). No model call or network wait is inside a transaction: the result and the closing of the runs it used
 * are one short transaction at the end. A spent budget or quota stores nothing, so the next sweep asks again.
 */
export function makeCheckLibrarySupport(deps: CheckLibrarySupportDependencies) {
  const stepV2 = makeLibrarySupportStep(deps);
  const stepV3 = makeLibrarySupportStepV3(deps);
  const policy = deps.policy ?? LIBRARY_SUPPORT_POLICY;

  /** What differs between a v2 and a v3: the checker's version, the step that asks the model, and how the revision's sentences are listed. */
  interface Track {
    readonly checkerVersion: string;
    readonly step: ReturnType<typeof makeLibrarySupportStep>;
    /** The sentences of one request: the v2 check's ten, a v3's thirteen. */
    readonly batchSentences: number;
    /** The sentences and the evidence, or `undefined` when the provenance cannot be read. */
    readonly list: (
      provenance: unknown,
    ) => { readonly evidence: LibraryEvidence; readonly listed: LibrarySentences } | undefined;
  }
  const trackV2 = (document: Parameters<typeof sentencesOfScroll>[0]): Track => ({
    checkerVersion: LIBRARY_SUPPORT_CHECK_VERSION,
    step: stepV2,
    batchSentences: LIBRARY_SUPPORT_BATCH_SENTENCES,
    list: (provenance) => {
      const parsed = ScrollProvenanceV2.safeParse(provenance);
      if (!parsed.success) return undefined;
      const evidence = libraryEvidenceOf(parsed.data);
      return { evidence, listed: sentencesOfScroll(document, evidence) };
    },
  });
  const trackV3 = (document: Parameters<typeof sentencesOfScrollV3>[0]): Track => ({
    checkerVersion: LIBRARY_SUPPORT_V3_CHECK_VERSION,
    step: stepV3,
    batchSentences: LIBRARY_SUPPORT_V3_BATCH_SENTENCES,
    list: (provenance) => {
      const parsed = ScrollProvenanceV3.safeParse(provenance);
      if (!parsed.success) return undefined;
      const evidence = libraryEvidenceOf(parsed.data);
      return { evidence, listed: sentencesOfScrollV3(document, evidence) };
    },
  });

  function trackOf(stored: unknown): Track | undefined {
    const document = readStoredScroll(stored);
    switch (document?.schemaVersion) {
      case SCROLL_DOCUMENT_V2_SCHEMA_VERSION:
        return trackV2(document);
      case SCROLL_DOCUMENT_V3_SCHEMA_VERSION:
        return trackV3(document);
      // A `scroll-document.v4` had every sentence proved while it was written (`story/fact-check.ts`), before it was ever stored.
      case SCROLL_SCHEMA:
      case SCROLL_DOCUMENT_SCHEMA_VERSION:
      case undefined:
        return undefined;
    }
  }

  /** Stores a result and closes the runs it used in one transaction; `kept` means another delivery already stored one. */
  async function store(
    check: Omit<StoredLibraryCheck, 'checkedAt'>,
    runs: readonly ClosingRun[],
  ): Promise<'written' | 'kept' | 'scope_refused'> {
    const stored = await deps.withScope(deps.authority, async (scope) => {
      for (const run of runs) await deps.harness.closeProductionRun(scope, run);
      return libraryCheckStore.write(productionTransactionOf(scope), check);
    });
    return stored.kind === 'entered' ? stored.value : 'scope_refused';
  }

  async function check(input: CheckLibrarySupportInput): Promise<CheckLibrarySupportResult> {
    const { assetId, revision } = input;
    const subject = await libraryCheckStore.readSubject(deps.db, assetId, revision);
    if (subject === undefined) return { kind: 'not_found', reason: 'revision_missing' };
    // Only a Scroll that went through the review gate is checked: a made-to-order revision has no row there and is never stored here.
    if (subject.review === null) return { kind: 'not_found', reason: 'not_under_review' };
    const track = trackOf(subject.document);
    if (track === undefined) return { kind: 'not_found', reason: 'not_a_v2_or_v3_scroll' };
    const { checkerVersion, step, batchSentences } = track;
    if (input.checkerVersion !== undefined && input.checkerVersion !== checkerVersion)
      return { kind: 'not_found', reason: 'other_checker_version' };
    const earlier = await libraryCheckStore.read(deps.db, assetId, revision, checkerVersion);
    if (earlier !== undefined && isFinal(earlier)) return { kind: 'reused', check: earlier };
    const round = earlier === undefined ? 1 : earlier.round + 1;
    // A later round asks only the batch that failed and those after it: the batches before it are read back from the ledger.
    const failures = earlier?.batchFailures ?? {};
    const resumeFrom = Math.max(0, ...Object.keys(failures).map(Number));
    const requestsBefore = earlier?.requests ?? 0;

    const base = {
      assetId,
      revision,
      checkerVersion,
      policyVersion: policy.id,
      round,
      batchFailures: failures,
    } as const;
    const nothing = (code: string, sentenceCount = 0, batches = 0) =>
      ({
        ...base,
        state: 'unchecked',
        code,
        verdict: 'unchecked',
        sentenceCount,
        batches,
        requests: requestsBefore,
        sentences: [],
      }) as const;
    /** A check no model could help with is final at once: it is stored with its reason and nothing is sent. */
    const refused = async (code: string): Promise<CheckLibrarySupportResult> => {
      const written = await store(nothing(code), []);
      if (written === 'scope_refused') return { kind: 'scope_refused' };
      const stored = await libraryCheckStore.read(deps.db, assetId, revision, checkerVersion);
      return stored === undefined ? { kind: 'scope_refused' } : { kind: 'reused', check: stored };
    };

    const read = track.list(subject.provenance);
    if (read === undefined) return refused('provenance_unreadable');
    const { evidence, listed } = read;
    if (listed.kind === 'refused') return refused(listed.code);
    const { sentences } = listed;

    const batches = Math.ceil(sentences.length / batchSentences);
    const needed = batches - resumeFrom + 1;
    if (input.requestCap !== undefined && batches <= LIBRARY_SUPPORT_MAX_BATCHES && needed > input.requestCap)
      return { kind: 'over_cap', needed };

    const outcome = await step.check({
      assetId,
      revision,
      failures,
      sentences,
      passages: evidence.passages,
      signal: input.signal,
    });
    if (outcome.kind === 'paused') return outcome;
    if (outcome.kind === 'advanced') {
      // Another delivery closed a run of this check: it stored the result, or is about to.
      const stored = await libraryCheckStore.read(deps.db, assetId, revision, checkerVersion);
      return stored === undefined ? { kind: 'paused', code: 'run_closed' } : { kind: 'reused', check: stored };
    }
    // The batches before `resumeFrom` were answered in an earlier round: the ledger gave them back for nothing, and their requests are in `requestsBefore`.
    const addedRequests = outcome.attemptCounts.reduce(
      (total, count, batch) => (batch < resumeFrom ? total : total + count),
      0,
    );
    const requests = requestsBefore + addedRequests;

    let result: Omit<StoredLibraryCheck, 'checkedAt'>;
    let closing: readonly ClosingRun[] = outcome.runs;
    if (outcome.kind === 'checked') {
      result = {
        ...base,
        state: 'checked',
        code: null,
        verdict: decideRevision(countsOf(outcome.results), policy),
        sentenceCount: outcome.results.length,
        batches: outcome.batches,
        requests,
        sentences: outcome.results,
      };
    } else if (outcome.code === RETRYABLE_CODE && outcome.failedBatch !== undefined) {
      // A conclusive provider failure: tried again in a later round while the rounds and the revision's bound of requests allow it. The batches
      // answered stay open to be read back; only the failed run is ended, since a failed run is ended for good.
      const failed = outcome.failedBatch;
      const nextFailures = { ...failures, [String(failed)]: (failures[String(failed)] ?? 0) + 1 };
      const again = mayTryAgain({ round, requests, batches: outcome.batches, failedBatch: failed });
      result = {
        ...nothing(again ? RETRYABLE_CODE : FINAL_PROVIDER_CODE, sentences.length, outcome.batches),
        batchFailures: nextFailures,
        requests,
      };
      if (again) closing = outcome.runs.filter((run) => run.state === 'failed');
    } else {
      result = { ...nothing(outcome.code, sentences.length, outcome.batches), requests };
    }
    const written = await store(result, closing);
    if (written === 'scope_refused') return { kind: 'scope_refused' };
    const stored = await libraryCheckStore.read(deps.db, assetId, revision, checkerVersion);
    if (stored === undefined) return { kind: 'scope_refused' };
    return written === 'written'
      ? { kind: 'stored', check: stored, requests: addedRequests }
      : { kind: 'reused', check: stored };
  }

  return check;
}
export type CheckLibrarySupport = ReturnType<typeof makeCheckLibrarySupport>;
