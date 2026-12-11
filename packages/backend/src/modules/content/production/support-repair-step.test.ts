import { describe, expect, it } from 'vitest';
import type {
  ContextItem,
  ProductionAuthority,
  ProductionProposeInput,
  ProductionReasoningHarness,
  ProposeOutcome,
  ReasoningRole,
  WithProductionScope,
} from '../../../reasoning/public.js';
import type { LibrarySentence } from '../domain/library-support.js';
import { SUPPORT_CHECKER_ROLE_IDS, SUPPORT_REPAIR_CHECK_VERSION, supportRepairWriterRole } from './support-repair.js';
import { makeSupportRepairStep, supportCheckRunId, supportRepairRunId } from './support-repair-step.js';
import { SUPPORT_CHECK_BATCH_SENTENCES } from './topics.js';

const authority: ProductionAuthority = { scopeId: 'scroll-supply', generation: 1 };
const JOB = '8a7d48fe-0397-4e00-91a8-b4700630880f';
const passages = [{ handle: 'e1', text: 'A passage of a labelled CI fixture, with a few words in it.' }];

const sentences = (count: number): readonly LibrarySentence[] =>
  Array.from({ length: count }, (_, index) => ({
    number: index + 1,
    text: `Sentence ${String(index + 1)} of a labelled CI fixture.`,
    cites: ['e1'],
    part: 'b1',
    field: 'paragraph' as const,
  }));

type Reply = (input: ProductionProposeInput<unknown>, call: number) => ProposeOutcome<unknown>;

/** A harness that answers each request as `reply` says and records what it was asked: a labelled CI fixture, never a provider. */
function fakeHarness(reply: Reply) {
  const proposals: ProductionProposeInput<unknown>[] = [];
  const harness = {
    proposeProduction(input: ProductionProposeInput<unknown>) {
      proposals.push(input);
      return Promise.resolve(reply(input, proposals.length));
    },
    readProductionRunAccounting: () =>
      Promise.resolve({
        kind: 'accounted' as const,
        attempts: [{ attemptId: 'attempt', usage: { inputTokens: 1, outputTokens: 1 } }],
      }),
    closeProductionRun: () => Promise.resolve('closed' as const),
  } as unknown as ProductionReasoningHarness;
  const withScope = ((_authority, work) =>
    work({} as never).then((value) => ({ kind: 'entered' as const, value }))) as WithProductionScope;
  const step = makeSupportRepairStep({
    authority,
    withScope,
    checker: { name: 'minimax', harness, roleId: SUPPORT_CHECKER_ROLE_IDS.minimax },
  });
  return { proposals, step, harness, withScope };
}

/** An accepted reply for the batch the request lists: every sentence supported, with the quote the checker gave. */
const supportedReply = (input: ProductionProposeInput<unknown>, repaired = false): ProposeOutcome<unknown> => {
  const listed = input.context.items.find((item) => item.ref === 'support:sentences')!.text.split('\n');
  const verdicts = listed.map((line) => ({
    number: (JSON.parse(line) as { n: number }).n,
    verdict: 'supported' as const,
    quote: 'a few words in it',
  }));
  return {
    kind: 'proposed',
    output: { sentences: verdicts, quotes: verdicts.map((verdict) => [verdict.number, 'a few words in it']) },
    attemptId: 'attempt',
    usage: { inputTokens: 1, outputTokens: 1, reasoningTokens: null, cachedTokens: null },
    repaired,
    reconciled: false,
  } as unknown as ProposeOutcome<unknown>;
};

const input = (count: number, overrides: { maxBatches?: number; draft?: 1 | 2 } = {}) => ({
  jobId: JOB,
  draft: overrides.draft ?? 1,
  sentences: sentences(count),
  passages,
  maxBatches: overrides.maxBatches ?? 6,
  signal: new AbortController().signal,
});

describe('the model step of the support check of a draft (D-484)', () => {
  it('asks twenty-five sentences at a time, in order, one run each, under the checker’s role and the check’s version', async () => {
    expect(SUPPORT_CHECK_BATCH_SENTENCES).toBe(25);
    const { proposals, step } = fakeHarness((request) => supportedReply(request));
    const outcome = await step.check(input(60));
    expect(outcome).toMatchObject({ kind: 'checked', batches: 3 });
    expect(
      proposals.map(
        (proposal) => proposal.context.items.find((item) => item.ref === 'support:sentences')!.text.split('\n').length,
      ),
    ).toEqual([25, 25, 10]);
    expect(proposals.map((proposal) => proposal.run.id)).toEqual(
      [0, 1, 2].map((batch) => supportCheckRunId(JOB, 1, batch)),
    );
    for (const proposal of proposals) {
      expect(proposal.run).toMatchObject({
        ownerModule: 'content',
        purpose: 'support-repair-check',
        policyVersion: SUPPORT_REPAIR_CHECK_VERSION,
      });
      expect(proposal.role).toMatchObject({
        id: 'content.library-support-check',
        version: SUPPORT_REPAIR_CHECK_VERSION,
      });
    }
    if (outcome.kind !== 'checked') throw new Error('CI expected a check');
    expect(outcome.results).toHaveLength(60);
    expect(outcome.results.every((result) => result.outcome === 'supported')).toBe(true);
    expect(outcome.runs).toEqual(
      [0, 1, 2].map((batch) => ({ runId: supportCheckRunId(JOB, 1, batch), state: 'completed' })),
    );
    expect(outcome.attempts).toHaveLength(3);
  });

  it('gives each draft runs of its own, so the second check never meets the first’s', () => {
    expect(supportCheckRunId(JOB, 1, 0)).not.toBe(supportCheckRunId(JOB, 2, 0));
    expect(supportCheckRunId(JOB, 1, 0)).not.toBe(supportCheckRunId(JOB, 1, 1));
    expect(supportCheckRunId(JOB, 1, 0)).toBe(supportCheckRunId(JOB, 1, 0));
    expect(supportRepairRunId(JOB)).toBe(supportRepairRunId(JOB));
    expect(supportRepairRunId(JOB)).not.toBe(supportCheckRunId(JOB, 1, 0));
  });

  it('asks nothing for no sentences, and nothing for a list longer than the check may send', async () => {
    const empty = fakeHarness((request) => supportedReply(request));
    expect(await empty.step.check(input(0))).toMatchObject({ kind: 'checked', batches: 0, results: [] });
    expect(empty.proposals).toHaveLength(0);
    const long = fakeHarness((request) => supportedReply(request));
    expect(await long.step.check(input(151))).toMatchObject({ kind: 'unchecked', code: 'too_long', batches: 7 });
    expect(long.proposals).toHaveLength(0);
    // The second check is held to fewer batches than the first.
    const second = fakeHarness((request) => supportedReply(request));
    expect(await second.step.check(input(76, { maxBatches: 3, draft: 2 }))).toMatchObject({
      kind: 'unchecked',
      code: 'too_long',
    });
    expect(await second.step.check(input(75, { maxBatches: 3, draft: 2 }))).toMatchObject({
      kind: 'checked',
      batches: 3,
    });
  });

  it('lets the harness repair one unusable reply in the whole check, and never a second', async () => {
    const { proposals, step } = fakeHarness((request, call) => supportedReply(request, call === 1));
    await step.check(input(60));
    expect(proposals.map((proposal) => proposal.limits?.allowRepair)).toEqual([true, false, false]);
    const none = fakeHarness((request) => supportedReply(request));
    await none.step.check(input(60));
    expect(none.proposals.map((proposal) => proposal.limits?.allowRepair)).toEqual([true, true, true]);
  });

  it('stops at the first batch with no usable reply, ends its run for good, and says why', async () => {
    const { proposals, step } = fakeHarness((request, call) =>
      call === 2
        ? ({ kind: 'invalid_output', attemptId: 'a', issues: [] } as unknown as ProposeOutcome<unknown>)
        : supportedReply(request),
    );
    const outcome = await step.check(input(60));
    expect(outcome).toMatchObject({ kind: 'unchecked', code: 'invalid_output', batches: 3 });
    expect(proposals).toHaveLength(2);
    if (outcome.kind !== 'unchecked') throw new Error('CI expected unchecked');
    expect(outcome.runs).toEqual([
      { runId: supportCheckRunId(JOB, 1, 0), state: 'completed' },
      { runId: supportCheckRunId(JOB, 1, 1), state: 'failed' },
    ]);
  });

  it('keeps the run of an attempt of unknown outcome open, never closing what may have been sent', async () => {
    const { step } = fakeHarness(() => ({ kind: 'unknown', attemptId: 'a' }) as unknown as ProposeOutcome<unknown>);
    const outcome = await step.check(input(10));
    expect(outcome).toMatchObject({ kind: 'unchecked', code: 'outcome_unknown', runs: [] });
  });

  it('pauses, without a verdict, for a spent budget, a spent quota and a full failure brake, and yields to a run another delivery closed', async () => {
    const replies: Record<string, ProposeOutcome<unknown>> = {
      budget: { kind: 'budget_exhausted', dimension: 'tokens', limit: 'role' } as never,
      quota: { kind: 'quota_unavailable' } as never,
      brake: { kind: 'refused', reason: 'failure_brake' } as never,
    };
    expect(await fakeHarness(() => replies['budget']!).step.check(input(10))).toMatchObject({
      kind: 'paused',
      code: 'budget_tokens_role',
    });
    expect(await fakeHarness(() => replies['quota']!).step.check(input(10))).toMatchObject({
      kind: 'paused',
      code: 'quota_unavailable',
    });
    expect(await fakeHarness(() => replies['brake']!).step.check(input(10))).toEqual({
      kind: 'paused',
      code: 'failure_brake',
    });
    expect(await fakeHarness(() => ({ kind: 'refused', reason: 'run_closed' }) as never).step.check(input(10))).toEqual(
      { kind: 'advanced' },
    );
  });
});

describe('the model step of the support repair (D-484)', () => {
  const writer = {
    id: 'content.scroll-writer',
    version: 'scroll-writer-v3a.v5',
    instructions: 'A writer’s instructions of a labelled CI fixture.',
    outputSchema: { parse: (value: unknown) => value },
    maxOutputTokens: 1_000,
  } as unknown as ReasoningRole<unknown>;
  const items: readonly ContextItem[] = [{ ref: 'support:problems', kind: 'support_problems', text: 'Sentence 1.' }];
  const repairInput = (harness: ProductionReasoningHarness) => ({
    jobId: JOB,
    policyVersion: 'scroll-production-v3.v8',
    writerHarness: harness,
    writer: supportRepairWriterRole(writer),
    items,
    signal: new AbortController().signal,
  });

  it('asks the writer once in a run of its own, with the harness’s one repair of a reply the compile refuses', async () => {
    const { proposals, step, harness } = fakeHarness(
      () => ({ kind: 'proposed', output: {}, attemptId: 'a' }) as unknown as ProposeOutcome<unknown>,
    );
    const outcome = await step.repair(repairInput(harness));
    expect(outcome).toMatchObject({ kind: 'proposed', runId: supportRepairRunId(JOB) });
    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({
      run: {
        id: supportRepairRunId(JOB),
        purpose: 'scroll-writer-support-repair',
        policyVersion: 'scroll-production-v3.v8',
      },
      limits: { allowRepair: true },
      context: { bundleRef: `scroll:${JOB}:support-repair`, items },
    });
  });

  it('ends the take, with a code and a receipt that holds no text, when the repair gives nothing usable', async () => {
    const { step, harness } = fakeHarness(
      () => ({ kind: 'failed', code: 'provider_failed', attemptId: 'a' }) as unknown as ProposeOutcome<unknown>,
    );
    const outcome = await step.repair(repairInput(harness));
    expect(outcome).toMatchObject({
      kind: 'ended',
      state: 'rejected',
      code: 'support_repair_provider_failed',
      runId: supportRepairRunId(JOB),
      receipt: { role: 'checks', kind: 'support_repair_failed', code: 'provider_failed' },
    });
  });

  it('leaves an attempt of unknown outcome unknown, pauses for a spent budget and yields to a closed run', async () => {
    const answer = (reply: ProposeOutcome<unknown>) => fakeHarness(() => reply);
    const unknown = answer({ kind: 'unknown', attemptId: 'a' } as never);
    expect(await unknown.step.repair(repairInput(unknown.harness))).toMatchObject({ kind: 'ended', state: 'unknown' });
    const spent = answer({ kind: 'budget_exhausted', dimension: 'requests', limit: 'role' } as never);
    expect(await spent.step.repair(repairInput(spent.harness))).toEqual({
      kind: 'paused',
      code: 'budget_requests_role',
    });
    const closed = answer({ kind: 'refused', reason: 'run_closed' } as never);
    expect(await closed.step.repair(repairInput(closed.harness))).toEqual({ kind: 'advanced' });
  });
});
