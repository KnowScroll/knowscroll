import { describe, expect, it, vi } from 'vitest';
import type {
  ProductionAuthority,
  ProductionReasoningHarness,
  WithProductionScope,
} from '../../../../reasoning/public.js';
import { LIVE_PICTURE_WRITER_INSTRUCTIONS } from '../../domain/live-picture/writer-instructions.js';
import type { WriteSample } from '../../domain/live-picture/request.js';
import {
  LIVE_PICTURE_JUDGE_FIX_PURPOSE,
  LIVE_PICTURE_WRITE_PURPOSE,
  LIVE_PICTURE_WRITER_MAX_OUTPUT_TOKENS,
  LIVE_PICTURE_WRITER_ROLE_ID,
  liveWriterRole,
  makeHarnessWriter,
  stopsTheRun,
  writerContext,
} from './writer.js';
import type { WriteRequest } from './types.js';

/** The writer over a fake production harness: no provider, no ledger. */
const authority: ProductionAuthority = { scopeId: 'scroll-supply', generation: 1 };
const budget = { requestsPerDay: 36, tokensPerDay: 1_200_000 };
const signal = new AbortController().signal;
const RUN = '0197a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

const sample: WriteSample = {
  scroll: 'How a kettle boils',
  picture: { id: 'p1', kind: 'flow', steps: [{ id: 'a', label: 'Heat in' }] },
  steps: [{ paragraph: 'Heat goes in.', state: { upTo: 1 }, links: [] }],
};
const example = {
  key: 'e',
  essay: 'Another',
  kind: 'flow',
  labels: ['One'],
  paragraphs: ['x'],
  code: '// e',
  judgeTotal: 8,
};
const first: WriteRequest = {
  sample,
  examples: [example, { ...example, key: 'f', code: '// f' }],
  attempt: 0,
  round: 0,
};
const repair: WriteRequest = {
  ...first,
  round: 1,
  repair: { previous: { code: 'old();', title: 'T' }, faultLines: '- outside: "x" (paragraph 1)' },
};

const judged = { code: 'judged();', title: 'Judged' };
const judgeFix: WriteRequest = {
  ...first,
  judgeFix: {
    judged,
    scores: { mechanism: 1, labels: 1, follows: 1, readable: 1, plate: 1 },
    total: 5,
    fixes: ['Put the label inside the box.'],
  },
};

interface Proposed {
  readonly role: { id: string; budget?: unknown; effort?: string; instructions: string; maxOutputTokens: number };
  readonly limits: unknown;
  readonly run: unknown;
  readonly context: { bundleRef: string; items: { ref: string; kind: string; text: string }[] };
}

function fixture(outcome: unknown) {
  const propose = vi.fn(() => Promise.resolve(outcome));
  const close = vi.fn(() => Promise.resolve('closed' as const));
  const read = vi.fn(() =>
    Promise.resolve({
      kind: 'accounted' as const,
      attempts: [
        { usage: { inputTokens: 9_000, outputTokens: 12_000 } },
        { usage: { inputTokens: null, outputTokens: 500 } },
      ],
    }),
  );
  const harness = {
    proposeProduction: propose,
    closeProductionRun: close,
    readProductionRunAccounting: read,
  } as unknown as ProductionReasoningHarness;
  const withScope = ((_authority: ProductionAuthority, work: (scope: unknown) => Promise<unknown>) =>
    work({}).then((value) => ({ kind: 'entered', value }))) as unknown as WithProductionScope;
  const write = makeHarnessWriter({ harness, withScope, authority, budget, newRunId: () => RUN });
  return { write, propose, close, read };
}

describe('the live code writer’s request', () => {
  it('asks MiniMax through the harness under its own role id, cap and 32,000 output tokens, with no harness repair', async () => {
    const proposed = {
      kind: 'proposed',
      output: { code: 'draw();', title: 'A picture' },
      attemptId: 'a1',
      usage: { inputTokens: 9_000, outputTokens: 12_000, reasoningTokens: null, cachedTokens: null },
      repaired: false,
      reconciled: false,
    };
    const { write, propose, close } = fixture(proposed);
    const outcome = await write(first, signal);
    expect(outcome).toEqual({
      kind: 'written',
      answer: { code: 'draw();', title: 'A picture' },
      // Counted from the ledger's attempts: a request the answer does not show (an unreadable first answer) is spent too.
      usage: { requests: 2, inputTokens: 9_000, outputTokens: 12_500 },
    });
    const [[input]] = propose.mock.calls as unknown as [[Proposed]];
    expect(input.role.id).toBe('content.live-picture-writer');
    expect(LIVE_PICTURE_WRITER_ROLE_ID).toBe('content.live-picture-writer');
    expect(input.role.maxOutputTokens).toBe(32_000);
    expect(LIVE_PICTURE_WRITER_MAX_OUTPUT_TOKENS).toBe(32_000);
    expect(input.role.budget).toEqual(budget);
    expect(input.role.effort).toBe('medium');
    expect(input.role.instructions).toBe(LIVE_PICTURE_WRITER_INSTRUCTIONS);
    expect(input.limits).toEqual({ allowRepair: false });
    expect(input.run).toMatchObject({ id: RUN, ownerModule: 'content', purpose: 'live-picture-write', authority });
    expect(close).toHaveBeenCalledWith({}, { runId: RUN, state: 'completed' });
  });

  it('puts the essay and the examples in the context, and on a repair the earlier answer and the faults as items of their own', () => {
    expect(writerContext(first).map((item) => `${item.kind}:${item.ref}`)).toEqual([
      'essay:essay:picture',
      'example:example:1',
      'example:example:2',
    ]);
    const items = writerContext(repair);
    expect(items.map((item) => item.kind)).toEqual([
      'essay',
      'example',
      'example',
      'previous_answer',
      'checker_faults',
    ]);
    expect(items[3]?.text).toBe('{"code":"old();","title":"T"}');
    expect(items[4]?.text).toContain('- outside: "x" (paragraph 1)');
    // Every item name is one the harness accepts (lowercase, digits, underscore).
    for (const item of items) expect(item.kind).toMatch(/^[a-z][a-z0-9_]{0,31}$/u);
  });

  it('puts the judged program and the judge’s scores and fixes in the context of the judge-fix request, as items of their own', () => {
    const items = writerContext(judgeFix);
    expect(items.map((item) => item.kind)).toEqual(['essay', 'example', 'example', 'judged_answer', 'judge_fixes']);
    expect(items[3]?.text).toBe('{"code":"judged();","title":"Judged"}');
    expect(items[4]?.text).toContain('gave it 5 of 10');
    expect(items[4]?.text).toContain('1. Put the label inside the box.');
    for (const item of items) expect(item.kind).toMatch(/^[a-z][a-z0-9_]{0,31}$/u);
    // A repair of the round's answer: the answer to repair and its faults, and the judge's fixes still asked; the judged program is not sent again.
    const repaired = writerContext({
      ...judgeFix,
      round: 1,
      repair: { previous: { code: 'fixed();' }, faultLines: '- outside: "x" (paragraph 1)' },
    });
    expect(repaired.map((item) => item.kind)).toEqual([
      'essay',
      'example',
      'example',
      'previous_answer',
      'checker_faults',
      'judge_fixes',
    ]);
    expect(repaired[3]?.text).toBe('{"code":"fixed();"}');
    // No other request carries a judge item.
    expect(writerContext(first).map((item) => item.kind)).not.toContain('judge_fixes');
    expect(writerContext(repair).map((item) => item.kind)).not.toContain('judge_fixes');
  });

  it('sends the judge-fix request through the same role, cap and tokens, recorded under its own purpose', async () => {
    const proposed = {
      kind: 'proposed',
      output: { code: 'draw();' },
      attemptId: 'a1',
      usage: { inputTokens: 1, outputTokens: 1, reasoningTokens: null, cachedTokens: null },
      repaired: false,
      reconciled: false,
    };
    const ordinary = fixture(proposed);
    await ordinary.write(first, signal);
    const fix = fixture(proposed);
    await fix.write(judgeFix, signal);
    const [[a]] = ordinary.propose.mock.calls as unknown as [[Proposed & { run: { purpose: string } }]];
    const [[b]] = fix.propose.mock.calls as unknown as [[Proposed & { run: { purpose: string } }]];
    expect(a.run.purpose).toBe(LIVE_PICTURE_WRITE_PURPOSE);
    expect(b.run.purpose).toBe(LIVE_PICTURE_JUDGE_FIX_PURPOSE);
    expect(b.role).toEqual(a.role);
    expect(b.role.maxOutputTokens).toBe(32_000);
    expect(b.limits).toEqual({ allowRepair: false });
  });

  it('accepts the prototype’s answer, ignores keys it does not keep, and refuses an answer with no program', () => {
    const { outputSchema } = liveWriterRole();
    const ok = outputSchema.safeParse({
      title: 't',
      controls: 'c',
      plan: { figure: 'x' },
      numbers: [],
      code: 'a();',
      extra: 1,
    });
    expect(ok.success).toBe(true);
    expect(outputSchema.safeParse({ title: 't' }).success).toBe(false);
    expect(outputSchema.safeParse({ code: '' }).success).toBe(false);
    expect(outputSchema.safeParse({ code: 'x'.repeat(24_001) }).success).toBe(false);
    expect(liveWriterRole().budget).toBeUndefined();
  });
});

describe('what the writer reports when nothing usable comes back', () => {
  it.each([
    [{ kind: 'budget_exhausted', dimension: 'role', limit: 'requests' }, 'budget_role_requests', true],
    [{ kind: 'failed', attemptId: 'a', code: 'HTTP_429_RATE_LIMIT_ERROR' }, 'failed_HTTP_429_RATE_LIMIT_ERROR', false],
    [{ kind: 'invalid_output', attemptId: 'a', reason: 'schema' }, 'invalid_output', false],
    [{ kind: 'refused', reason: 'provider_unavailable' }, 'refused_provider_unavailable', true],
    [{ kind: 'quota_unavailable', attemptId: 'a' }, 'quota_unavailable', true],
    [{ kind: 'unknown', attemptId: 'a' }, 'unknown', false],
  ])('maps %o to %s (stop the run: %s)', async (outcome, code, stop) => {
    const { write } = fixture(outcome);
    expect(await write(first, signal)).toMatchObject({ kind: 'failed', code, stop });
  });

  it('marks an unknown outcome as unknown, and no other: it ends its own attempt, is never resent and stops no other', async () => {
    const late = await fixture({ kind: 'unknown', attemptId: 'a' }).write(first, signal);
    expect(late).toMatchObject({ kind: 'failed', code: 'unknown', stop: false, unknown: true });
    const refused = await fixture({ kind: 'failed', attemptId: 'a', code: 'HTTP_500' }).write(first, signal);
    expect(refused).not.toHaveProperty('unknown');
  });

  it('closes the run as failed, except an unknown attempt (nothing may resend it) and a run already closed', async () => {
    const failed = fixture({ kind: 'failed', attemptId: 'a', code: 'HTTP_500' });
    await failed.write(first, signal);
    expect(failed.close).toHaveBeenCalledWith({}, { runId: RUN, state: 'failed' });
    const unknown = fixture({ kind: 'unknown', attemptId: 'a' });
    await unknown.write(first, signal);
    expect(unknown.close).not.toHaveBeenCalled();
    const closed = fixture({ kind: 'refused', reason: 'run_closed' });
    await closed.write(first, signal);
    expect(closed.close).not.toHaveBeenCalled();
  });

  it('knows which outcomes end a whole run', () => {
    for (const outcome of ['budget_exhausted', 'quota_unavailable', 'refused']) expect(stopsTheRun(outcome)).toBe(true);
    // An unknown outcome ends only the attempt that made it (D-483): the others' requests are separate calls.
    for (const outcome of ['unknown', 'failed', 'invalid_output', 'proposed']) expect(stopsTheRun(outcome)).toBe(false);
  });
});
