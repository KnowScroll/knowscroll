import { describe, expect, it } from 'vitest';
import type {
  ProductionAuthority,
  ProductionProposeInput,
  ProductionReasoningHarness,
  ProposeOutcome,
  WithProductionScope,
} from '../../../reasoning/public.js';
import { RECIPES } from '../domain/library/index.js';
import { evidencePassages } from './evidence.js';
import type { StoredLibraryCheck } from './library-support-store.js';
import { LIBRARY_SUPPORT_V3_CHECK_VERSION } from './library-support-v3.js';
import { fixtureResearchPageV2 } from './orrin.fixture.js';
import { spikePlanV3 } from './spike-v3/plans.js';
import { storedScrollV3 } from './stored-v3.js';
import { bestQuote, cleanDraft, UNCITED, withSentence } from './support-repair.fixture.js';
import { SUPPORT_CHECKER_ROLE_IDS, SUPPORT_REPAIR_CHECK_VERSION } from './support-repair.js';
import { makeSupportRepairReplay, type SupportReplayReader } from './support-repair-replay.js';
import { writerContextV3 } from './writer-v3.js';

/**
 * The replay of the support repair's check on stored revisions (D-484), over a fake store and a fake checker: labelled CI fixtures, never a provider.
 * The revisions are the invented Orrin essay, and the checker marks the one sentence a test says it should.
 */

const authority: ProductionAuthority = { scopeId: 'scroll-supply', generation: 1 };
const A = '00000000-0000-4000-8000-0000000000a1';
const B = '00000000-0000-4000-8000-0000000000b2';
const passages = evidencePassages([fixtureResearchPageV2]);
const context = writerContextV3(RECIPES.seasons, 1, spikePlanV3('seasons'), passages, [fixtureResearchPageV2]);
const compile = (draft: ReturnType<typeof cleanDraft>) => {
  const compiled = storedScrollV3(draft, context, {
    runId: '00000000-0000-4000-8000-000000000001',
    attemptIds: ['00000000-0000-4000-8000-000000000002'],
    model: 'MiniMax-M3.1-Flash',
  });
  if (compiled.kind !== 'compiled') throw new Error(`CI expected a compile, got ${JSON.stringify(compiled)}`);
  return compiled;
};
const flagged = compile(withSentence(cleanDraft(), 5, UNCITED));
const clean = compile(cleanDraft());

const stored: StoredLibraryCheck = {
  assetId: A,
  revision: 2,
  checkerVersion: LIBRARY_SUPPORT_V3_CHECK_VERSION,
  state: 'checked',
  code: null,
  verdict: 'passed',
  policyVersion: 'library-support-policy.v2',
  round: 1,
  batchFailures: {},
  sentenceCount: 2,
  batches: 1,
  requests: 5,
  sentences: [
    { n: 1, part: 'b1', field: 'paragraph', text: 'A sentence the library check passed.', outcome: 'supported' },
    {
      n: 2,
      part: 'b4',
      field: 'paragraph',
      text: UNCITED,
      outcome: 'unsupported',
      kind: 'not_stated',
      problem: 'No passage says it.',
    },
  ],
  checkedAt: '2026-12-11T10:00:00.000Z',
};

function world(
  options: {
    readonly checker?: (text: string) => 'unsupported' | 'unclear' | undefined;
    readonly fails?: ProposeOutcome<unknown>;
  } = {},
) {
  const proposals: ProductionProposeInput<unknown>[] = [];
  const closed: { readonly runId: string; readonly state: string }[] = [];
  const revisions = new Map<
    string,
    { document: unknown; provenance: unknown; review: 'held' | 'released' | 'rejected' | null }
  >([
    [`${A}:2`, { document: flagged.document, provenance: flagged.provenance, review: 'rejected' }],
    [`${A}:3`, { document: clean.document, provenance: clean.provenance, review: 'held' }],
    [`${B}:1`, { document: { schemaVersion: 'scroll-document.v2' }, provenance: undefined, review: 'released' }],
  ]);
  const reader: SupportReplayReader = {
    newestRevision: (assetId) => Promise.resolve(assetId === A ? 3 : assetId === B ? 1 : undefined),
    subject: (assetId, revision) => Promise.resolve(revisions.get(`${assetId}:${String(revision)}`)),
    existing: (assetId, revision) => Promise.resolve(assetId === A && revision === 2 ? stored : undefined),
  };
  const harness = {
    proposeProduction(input: ProductionProposeInput<unknown>) {
      proposals.push(input);
      if (options.fails !== undefined) return Promise.resolve(options.fails);
      const passageLines = new Map(
        input.context.items
          .filter((item) => item.kind === 'cited_passages')
          .flatMap((item) => item.text.split('\n'))
          .map((line) => [/^\[(e\d+)\]/u.exec(line)![1]!, line.replace(/^\[e\d+\]\s*/u, '')]),
      );
      const verdicts = input.context.items
        .find((item) => item.ref === 'support:sentences')!
        .text.split('\n')
        .map((line) => {
          const sentence = JSON.parse(line) as { n: number; text: string; cites: string[]; label?: boolean };
          const flag = options.checker?.(sentence.text);
          if (flag === 'unsupported')
            return {
              n: sentence.n,
              verdict: 'unsupported' as const,
              kind: 'not_stated' as const,
              problem: 'No cited passage says it.',
            };
          if (sentence.label === true && sentence.text.split(/\s+/u).length <= 4)
            return { n: sentence.n, verdict: 'no_claim' as const };
          const quote =
            flag === 'unclear'
              ? 'words in no passage of this fixture'
              : bestQuote(
                  sentence.text,
                  sentence.cites.flatMap((handle) => passageLines.get(handle) ?? []),
                );
          return quote === undefined
            ? { n: sentence.n, verdict: 'no_claim' as const }
            : { n: sentence.n, verdict: 'supported' as const, quote };
        });
      return Promise.resolve({
        kind: 'proposed',
        output: input.role.outputSchema.parse({ sentences: verdicts }),
        attemptId: 'attempt',
        usage: { inputTokens: 1, outputTokens: 1, reasoningTokens: null, cachedTokens: null },
        repaired: false,
        reconciled: false,
      } as unknown as ProposeOutcome<unknown>);
    },
    readProductionRunAccounting: () =>
      Promise.resolve({
        kind: 'accounted' as const,
        attempts: [{ attemptId: 'attempt', usage: { inputTokens: 1, outputTokens: 1 } }],
      }),
    closeProductionRun: (_scope: unknown, run: { runId: string; state: string }) => {
      closed.push(run);
      return Promise.resolve('closed' as const);
    },
  } as unknown as ProductionReasoningHarness;
  const withScope = ((_authority, work) =>
    work({} as never).then((value) => ({ kind: 'entered' as const, value }))) as WithProductionScope;
  const replay = makeSupportRepairReplay({
    reader,
    authority,
    withScope,
    checker: { name: 'minimax', harness, roleId: SUPPORT_CHECKER_ROLE_IDS.minimax },
  });
  const lines: Parameters<Parameters<typeof replay>[2]>[0][] = [];
  const run = (targets: Parameters<typeof replay>[0]['targets'], maxRequests = 50) =>
    replay({ targets, maxRequests }, new AbortController().signal, (line) => lines.push(line));
  return { run, lines, proposals, closed };
}

describe('the replay of the support repair’s check (D-484)', () => {
  it('prints, for a stored revision, the sentences the check marks, with their words, and what the library check had stored for it', async () => {
    const { run, lines, proposals } = world({ checker: (text) => (text === UNCITED ? 'unsupported' : undefined) });
    const summary = await run([{ assetId: A, revision: 2 }]);
    expect(summary).toMatchObject({
      checkVersion: SUPPORT_REPAIR_CHECK_VERSION,
      checker: 'minimax',
      status: 'done',
      revisions: 1,
      checked: 1,
      clean: 0,
      marked: 1,
      sentences: 54,
      skipped: 8,
      overFlagged: 0,
      skippedForCap: 0,
      stopped: null,
    });
    expect(proposals).toHaveLength(3);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      assetId: A,
      revision: 2,
      review: 'rejected',
      outcome: 'checked',
      sentences: 54,
      skipped: 8,
      take: 'repair',
      unsupportedShare: 0.0185,
      unsupported: 1,
      unclear: 0,
      batches: 3,
      requests: 3,
      marked: [
        {
          part: 'b4',
          field: 'paragraph',
          outcome: 'unsupported',
          kind: 'not_stated',
          text: UNCITED,
          problem: 'No cited passage says it.',
        },
      ],
      // The library support check's stored result, for the same revision: what it had marked.
      existing: {
        checkerVersion: LIBRARY_SUPPORT_V3_CHECK_VERSION,
        verdict: 'passed',
        unsupported: 1,
        marked: [{ part: 'b4', outcome: 'unsupported', text: UNCITED }],
      },
    });
  });

  it('takes the newest revision of an asset when none is named, reports a clean one as clean, and sends no sentence of it for repair', async () => {
    const { run, lines } = world();
    const summary = await run([{ assetId: A }]);
    expect(lines[0]).toMatchObject({
      revision: 3,
      review: 'held',
      outcome: 'checked',
      unsupported: 0,
      unclear: 0,
      marked: [],
    });
    expect(lines[0]).not.toHaveProperty('existing');
    expect(summary).toMatchObject({ checked: 1, clean: 1, marked: 0 });
  });

  it('marks a sentence the checker could not quote as unclear, with the rule its verdict broke', async () => {
    const { run, lines } = world({ checker: (text) => (text === UNCITED ? 'unclear' : undefined) });
    await run([{ assetId: A, revision: 2 }]);
    expect(lines[0]).toMatchObject({
      unsupported: 0,
      unclear: 1,
      marked: [{ outcome: 'unclear', code: 'quote_not_in_cited_passages', text: UNCITED }],
    });
  });

  it('says what a take would do with the marks (D-487): hold a clean one, repair a few, and hold as written one the checker marked over 15 %', async () => {
    const clean = world();
    await clean.run([{ assetId: A, revision: 3 }]);
    expect(clean.lines[0]).toMatchObject({ take: 'held', unsupportedShare: 0, skipped: 8, sentences: 53 });
    // Nine of the 53 sentences it is asked about are 17 %.
    let marked = 0;
    const over = world({ checker: () => (marked++ < 9 ? 'unsupported' : undefined) });
    const summary = await over.run([{ assetId: A, revision: 3 }]);
    expect(over.lines[0]).toMatchObject({ unsupported: 9, take: 'over_flagged', unsupportedShare: 0.1698 });
    expect(summary).toMatchObject({ overFlagged: 1, skipped: 8 });
  });

  it('closes every run it used and gives each replay runs of its own, so a second replay is a new measurement', async () => {
    const first = world();
    await first.run([{ assetId: A, revision: 3 }]);
    expect(first.closed).toHaveLength(3);
    expect(first.closed.every((run) => run.state === 'completed')).toBe(true);
    const second = world();
    await second.run([{ assetId: A, revision: 3 }]);
    expect(second.proposals.map((proposal) => proposal.run.id)).not.toEqual(
      first.proposals.map((proposal) => proposal.run.id),
    );
  });

  it('says why a revision cannot be replayed, and goes on to the next', async () => {
    const { run, lines } = world();
    const summary = await run([
      { assetId: B },
      { assetId: '00000000-0000-4000-8000-0000000000c3' },
      { assetId: A, revision: 9 },
      { assetId: A, revision: 3 },
    ]);
    expect(lines.map((line) => [line.outcome, line.code ?? null])).toEqual([
      ['not_replayable', 'not_a_v3_scroll'],
      ['not_replayable', 'revision_missing'],
      ['not_replayable', 'revision_missing'],
      ['checked', null],
    ]);
    expect(summary).toMatchObject({ status: 'done', revisions: 4, checked: 1 });
  });

  it('skips, rather than starts, a revision whose check might pass the cap, and says the measure is partial', async () => {
    // A revision of 62 sentences is 3 batches and may need one more for a repaired reply: 4 requests.
    const { run, lines, proposals } = world();
    const summary = await run(
      [
        { assetId: A, revision: 2 },
        { assetId: A, revision: 3 },
      ],
      5,
    );
    expect(lines.map((line) => line.outcome)).toEqual(['checked', 'over_cap']);
    expect(lines[1]).toMatchObject({ code: 'max_requests' });
    expect(proposals).toHaveLength(3);
    expect(summary).toMatchObject({ status: 'partial', skippedForCap: 1, requestsSent: 3 });
    // A cap of zero reads and sends nothing.
    const none = world();
    expect(await none.run([{ assetId: A, revision: 2 }], 0)).toMatchObject({
      status: 'partial',
      skippedForCap: 1,
      requestsSent: 0,
    });
    expect(none.proposals).toHaveLength(0);
  });

  it('stops, and says so, when the checker’s budget is spent or an attempt may have been sent', async () => {
    const spent = world({ fails: { kind: 'budget_exhausted', dimension: 'requests', limit: 'role' } as never });
    const summary = await spent.run([
      { assetId: A, revision: 3 },
      { assetId: A, revision: 2 },
    ]);
    expect(summary).toMatchObject({ status: 'stopped', stopped: 'paused', checked: 0 });
    expect(spent.lines).toHaveLength(1);
    const unknown = world({ fails: { kind: 'unknown', attemptId: 'a' } as never });
    expect(
      await unknown.run([
        { assetId: A, revision: 3 },
        { assetId: A, revision: 2 },
      ]),
    ).toMatchObject({ status: 'stopped', stopped: 'outcome_unknown' });
    expect(unknown.lines[0]).toMatchObject({ outcome: 'unchecked', code: 'outcome_unknown' });
    // The run of the attempt that may have been sent stays open.
    expect(unknown.closed).toEqual([]);
  });
});
