import { describe, expect, it, vi } from 'vitest';
import type {
  ProductionAuthority,
  ProductionReasoningHarness,
  WithProductionScope,
} from '../../../../reasoning/public.js';
import { JUDGE_INSTRUCTIONS } from '../../domain/live-picture/judge.js';
import type { WriteSample } from '../../domain/live-picture/request.js';
import { makeHarnessJudge, type JudgedPicture } from './judge.js';
import type { JudgeRequest } from './types.js';

/** The strict judge over a fake harness: no provider, no pictures sent. */
const authority: ProductionAuthority = { scopeId: 'scroll-supply', generation: 1 };
const budget = { requestsPerDay: 40, tokensPerDay: 400_000 };
const signal = new AbortController().signal;
const RUN = '0197a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c';
const sample: WriteSample = { scroll: 'A', picture: { id: 'p1' }, steps: [] };

const request: JudgeRequest = {
  sample,
  attempt: 1,
  pictures: [0, 2].map((state) => ({
    label: `Paragraph ${String(state + 1)}`,
    paragraph: `Words of ${String(state)}.`,
    shot: { state, mediaType: 'image/jpeg' as const, bytes: new Uint8Array([0xff, 0xd8, state]) },
  })),
};

function fixture(outcome: unknown) {
  const propose = vi.fn(() => Promise.resolve(outcome));
  const harness = {
    proposeProduction: propose,
    closeProductionRun: vi.fn(() => Promise.resolve('closed' as const)),
    readProductionRunAccounting: vi.fn(() =>
      Promise.resolve({ kind: 'accounted' as const, attempts: [{ usage: { inputTokens: 1_800, outputTokens: 350 } }] }),
    ),
  } as unknown as ProductionReasoningHarness;
  const seen: (readonly JudgedPicture[])[] = [];
  const withScope = ((_a: ProductionAuthority, work: (scope: unknown) => Promise<unknown>) =>
    work({}).then((value) => ({ kind: 'entered', value }))) as unknown as WithProductionScope;
  const judge = makeHarnessJudge({
    harnessFor: (pictures) => {
      seen.push(pictures);
      return harness;
    },
    withScope,
    authority,
    budget,
    newRunId: () => RUN,
  });
  return { judge, propose, seen };
}

const proposed = (text: string) => ({
  kind: 'proposed',
  output: { text },
  attemptId: 'j1',
  usage: { inputTokens: 1_800, outputTokens: 350, reasoningTokens: null, cachedTokens: null },
  repaired: false,
  reconciled: false,
});

describe('the strict judge of a live picture', () => {
  it('shows Sonnet the screenshots in order with the rubric, and reads the verdict from its lines', async () => {
    const { judge, propose, seen } = fixture(
      proposed('SCORES mechanism=2 labels=1 follows=2 readable=2 plate=1 total=8\nFIX: enlarge the labels'),
    );
    const outcome = await judge(request, signal);
    expect(outcome).toEqual({
      kind: 'judged',
      verdict: {
        scores: { mechanism: 2, labels: 1, follows: 2, readable: 2, plate: 1 },
        total: 8,
        fixes: ['enlarge the labels'],
      },
      usage: { requests: 1, inputTokens: 1_800, outputTokens: 350 },
    });
    expect(seen).toHaveLength(1);
    expect(seen[0]?.map((picture) => [...picture.bytes])).toEqual([
      [0xff, 0xd8, 0],
      [0xff, 0xd8, 2],
    ]);
    const [[input]] = propose.mock.calls as unknown as [
      [{ role: { id: string; instructions: string; budget: unknown }; context: { items: { text: string }[] } }],
    ];
    expect(input.role.id).toBe('content.picture-judge');
    expect(input.role.instructions).toContain(JUDGE_INSTRUCTIONS);
    expect(input.role.budget).toEqual(budget);
    expect(input.context.items.map((item) => item.text)).toEqual([
      '1. Paragraph 1\n2. Paragraph 3',
      expect.stringContaining('Picture 2 (Paragraph 3): Words of 2.') as unknown as string,
    ]);
  });

  it('says the judge gave no verdict when its lines cannot be read, and does not stop the run for it', async () => {
    const { judge } = fixture(proposed('A fine picture!'));
    expect(await judge(request, signal)).toMatchObject({ kind: 'not_judged', code: 'verdict_unreadable', stop: false });
  });

  it.each([
    [{ kind: 'budget_exhausted', dimension: 'role', limit: 'tokens' }, 'budget_exhausted_role_tokens', true],
    [{ kind: 'unknown', attemptId: 'a' }, 'unknown', false],
    [{ kind: 'failed', attemptId: 'a', code: 'HTTP_529' }, 'failed_HTTP_529', false],
    [{ kind: 'invalid_output', attemptId: 'a', reason: 'schema' }, 'invalid_output', false],
  ])('reports %o as not judged: %s (stop the run: %s)', async (outcome, code, stop) => {
    const { judge } = fixture(outcome);
    expect(await judge(request, signal)).toMatchObject({ kind: 'not_judged', code, stop });
  });
});
