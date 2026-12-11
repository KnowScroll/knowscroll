import { describe, expect, it, vi } from 'vitest';
import type {
  ProductionAuthority,
  ProductionReasoningHarness,
  WithProductionScope,
} from '../../../reasoning/public.js';
import { judgePictures, PICTURE_JUDGE_ROLE_ID, pictureJudgeRole, type PictureJudgeRequest } from './picture-judge.js';

/** CI fixtures: a fake harness and scope, no provider call. */
const authority: ProductionAuthority = { scopeId: 'scroll-supply', generation: 1 };
const request: PictureJudgeRequest = {
  instructions: 'A good picture is plain and readable at a glance.',
  question: 'Is the second picture a faithful, clean redraw of the first?',
  pictureLabels: ['reference', 'drawn state 2'],
  runId: '0197a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
};
const signal = new AbortController().signal;

/** The part of the harness input these tests read back. */
interface ProposedInput {
  readonly role: { id: string; budget?: unknown; effort?: string; instructions: string };
  readonly limits: unknown;
  readonly run: unknown;
  readonly context: { items: readonly { text: string }[] };
}

function fixture(outcome: unknown) {
  const propose = vi.fn(() => Promise.resolve(outcome));
  const close = vi.fn(() => Promise.resolve('closed' as const));
  const harness = { proposeProduction: propose, closeProductionRun: close } as unknown as ProductionReasoningHarness;
  const withScope = ((_authority: ProductionAuthority, work: (scope: unknown) => Promise<unknown>) =>
    work({}).then((value) => ({ kind: 'entered', value }))) as unknown as WithProductionScope;
  return {
    deps: { harness, withScope, authority, budget: { requestsPerDay: 40, tokensPerDay: 400_000 } },
    propose,
    close,
  };
}

describe('the picture judge', () => {
  it('asks once under its own role id and cap, with the pictures listed in order, no repair, and returns the judge’s text', async () => {
    const proposed = {
      kind: 'proposed',
      output: { text: 'Yes: clean.' },
      attemptId: 'attempt-1',
      usage: { inputTokens: 1_700, outputTokens: 60, reasoningTokens: null, cachedTokens: null },
      repaired: false,
      reconciled: false,
    };
    const { deps, propose, close } = fixture(proposed);
    expect(await judgePictures(deps, request, signal)).toEqual({
      kind: 'judged',
      text: 'Yes: clean.',
      attemptId: 'attempt-1',
      usage: proposed.usage,
    });
    expect(propose).toHaveBeenCalledTimes(1);
    const [[input]] = propose.mock.calls as unknown as [[ProposedInput]];
    expect(input.role.id).toBe('content.picture-judge');
    expect(PICTURE_JUDGE_ROLE_ID).toBe('content.picture-judge');
    expect(input.role.budget).toEqual({ requestsPerDay: 40, tokensPerDay: 400_000 });
    expect(input.role.effort).toBe('high');
    expect(input.role.instructions).toContain(request.instructions);
    expect(input.limits).toEqual({ allowRepair: false });
    expect(input.run).toMatchObject({ id: request.runId, ownerModule: 'content', purpose: 'picture-judge' });
    expect(input.context.items.map((item) => item.text)).toEqual(['1. reference\n2. drawn state 2', request.question]);
    expect(close).toHaveBeenCalledWith({}, { runId: request.runId, state: 'completed' });
  });

  it('accepts only a JSON object with a non-empty text, and the role validates it', () => {
    const { outputSchema } = pictureJudgeRole('x');
    expect(outputSchema.safeParse({ text: 'ok' }).success).toBe(true);
    expect(outputSchema.safeParse({ text: '' }).success).toBe(false);
    expect(outputSchema.safeParse({ text: 'ok', extra: 1 }).success).toBe(false);
    expect(outputSchema.safeParse({ verdict: 'ok' }).success).toBe(false);
  });

  it.each([
    [{ kind: 'budget_exhausted', dimension: 'role', limit: 'requests' }, 'budget_exhausted', 'role_requests', 1],
    [{ kind: 'failed', attemptId: 'a', code: 'HTTP_429_RATE_LIMIT_ERROR' }, 'failed', 'HTTP_429_RATE_LIMIT_ERROR', 1],
    [{ kind: 'invalid_output', attemptId: 'a', reason: 'schema' }, 'invalid_output', undefined, 1],
    [{ kind: 'refused', reason: 'provider_unavailable' }, 'refused', 'provider_unavailable', 1],
  ])('reports %o as not judged and closes the run as failed', async (outcome, name, code, closed) => {
    const { deps, close } = fixture(outcome);
    expect(await judgePictures(deps, request, signal)).toMatchObject({
      kind: 'not_judged',
      outcome: name,
      ...(code === undefined ? {} : { code }),
    });
    expect(close).toHaveBeenCalledTimes(closed);
    expect(close).toHaveBeenCalledWith({}, { runId: request.runId, state: 'failed' });
  });

  it('leaves the run of an unknown outcome open, so nothing resends it, and does not close a run already closed', async () => {
    const unknown = fixture({ kind: 'unknown', attemptId: 'a' });
    expect(await judgePictures(unknown.deps, request, signal)).toEqual({
      kind: 'not_judged',
      outcome: 'unknown',
      attemptId: 'a',
    });
    expect(unknown.close).not.toHaveBeenCalled();
    const closedAlready = fixture({ kind: 'refused', reason: 'run_closed' });
    expect(await judgePictures(closedAlready.deps, request, signal)).toMatchObject({ outcome: 'refused' });
    expect(closedAlready.close).not.toHaveBeenCalled();
  });

  it('refuses a request that is out of bounds before anything is reserved', async () => {
    for (const bad of [
      { ...request, instructions: ' ' },
      { ...request, question: '' },
      { ...request, pictureLabels: [] },
      { ...request, pictureLabels: Array.from({ length: 9 }, () => 'x') },
      { ...request, pictureLabels: ['has <markup>'] },
    ]) {
      const { deps, propose } = fixture({ kind: 'unknown', attemptId: 'a' });
      expect(await judgePictures(deps, bad, signal)).toEqual({
        kind: 'not_judged',
        outcome: 'refused',
        code: 'request_invalid',
      });
      expect(propose).not.toHaveBeenCalled();
    }
  });
});
