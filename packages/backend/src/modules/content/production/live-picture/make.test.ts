import { describe, expect, it, vi } from 'vitest';
import type { Fault } from '../../domain/live-picture/faults.js';
import { LIVE_PICTURE_GATE, type Verdict } from '../../domain/live-picture/judge.js';
import type { LibraryExample, WriteSample } from '../../domain/live-picture/request.js';
import {
  boundedOptions,
  makeLivePicture,
  MAX_BEST,
  MAX_ROUNDS,
  type JudgementSeen,
  type MakeDependencies,
  type RoundSeen,
} from './make.js';
import type {
  CheckRequest,
  CheckResult,
  JudgeOutcome,
  JudgeRequest,
  Shot,
  WriteOutcome,
  WriteRequest,
} from './types.js';

/** The generator's loop with every port faked: no model, no browser. */
const never = new AbortController().signal;

const sample = (paragraphs = 4): WriteSample => ({
  scroll: 'How an engine works',
  picture: { id: 'p1', kind: 'flow', title: 'Strokes', steps: [{ id: 'a', label: 'Intake' }] },
  // The second state is one a control reaches: it has no paragraph.
  steps: Array.from({ length: paragraphs + 1 }, (_, index) => ({
    paragraph: index === 1 ? undefined : `Paragraph text ${String(index)}.`,
    state: { upTo: index + 1 },
    links: [],
  })),
});

const library: readonly LibraryExample[] = [
  {
    key: 'near',
    essay: 'Another engine',
    kind: 'flow',
    labels: ['Intake'],
    paragraphs: ['Paragraph text'],
    code: '// near',
    judgeTotal: 8,
  },
  { key: 'far', essay: 'Stars', kind: 'grid', labels: [], paragraphs: [], code: '// far', judgeTotal: 8 },
];

const usage = (requests = 1, inputTokens = 1_000, outputTokens = 5_000) => ({ requests, inputTokens, outputTokens });
const shot = (state: number): Shot => ({ state, mediaType: 'image/jpeg', bytes: new Uint8Array([0xff, 0xd8, state]) });
const fault = (text = 'text/text: "a" over "b"'): Fault => ({
  kind: 'text/text',
  text,
  scheme: 'light',
  place: { state: 2, offset: 0 },
});
const verdict = (total: number): Verdict => ({
  scores: { mechanism: 2, labels: 2, follows: 2, readable: 2, plate: 2 },
  total,
  fixes: total < 10 ? ['fix it'] : [],
});

const clean = (states: number, height = 300): CheckResult => ({
  faults: [],
  height,
  shots: Array.from({ length: states }, (_, state) => shot(state)),
  fonts: 'real',
  millis: 10,
  schemes: ['light', 'dark'],
});
const faulty = (faults: Fault[]): CheckResult => ({
  faults,
  shots: [],
  fonts: 'real',
  millis: 10,
  schemes: ['light', 'dark'],
});

/** A writer that answers each attempt's calls, in order, from a script (a call past the script fails), and records what it was asked. */
function scriptedWriter(codes: Record<number, readonly (string | WriteOutcome)[]>) {
  const asked: WriteRequest[] = [];
  const calls = new Map<number, number>();
  const write = vi.fn((request: WriteRequest): Promise<WriteOutcome> => {
    asked.push(request);
    const call = calls.get(request.attempt) ?? 0;
    calls.set(request.attempt, call + 1);
    const next = codes[request.attempt]?.[call];
    if (next === undefined)
      return Promise.resolve({ kind: 'failed', code: 'script_ended', usage: usage(1, 0, 0), stop: false });
    return Promise.resolve(
      typeof next === 'string' ? { kind: 'written', answer: { code: next, title: `t ${next}` }, usage: usage() } : next,
    );
  });
  return { write, asked };
}

function dependencies(over: Partial<MakeDependencies> & Pick<MakeDependencies, 'write'>): MakeDependencies {
  return {
    check: vi.fn((request: CheckRequest) =>
      Promise.resolve(request.program.includes('BAD') ? faulty([fault()]) : clean(request.states.length)),
    ),
    judge: vi.fn((): Promise<JudgeOutcome> =>
      Promise.resolve({ kind: 'judged', verdict: verdict(8), usage: usage(1, 2_000, 300) }),
    ),
    library,
    ...over,
  };
}

describe('the generator’s loop', () => {
  it('writes best of three, repairs from the exact fault lines, judges every clean attempt and stores the best total at or over the gate', async () => {
    const { write, asked } = scriptedWriter({
      0: ['clean 0'], // clean at once
      1: ['BAD 1a', 'clean 1'], // one repair
      2: ['BAD 2a', 'BAD 2b', 'BAD 2c'], // never clean: three requests, two repairs
    });
    const judge = vi.fn((request: JudgeRequest): Promise<JudgeOutcome> =>
      Promise.resolve({ kind: 'judged', verdict: verdict(request.attempt === 0 ? 7 : 9), usage: usage(1, 2_000, 300) }),
    );
    const result = await makeLivePicture(dependencies({ write, judge }), sample(), { best: 3, rounds: 2 }, never);

    expect(result.decision).toBe('store');
    expect(result.winner?.attempt).toBe(1);
    expect(result.winner?.round).toBe(1);
    expect(result.winner?.answer.code).toBe('clean 1');
    expect(result.winner?.verdict.total).toBe(9);
    expect(result.winner?.height).toBe(300);
    expect(result.gate).toBe(LIVE_PICTURE_GATE);
    expect(result.exampleKeys).toEqual(['near', 'far']);
    // Attempt 0 one request, attempt 1 two, attempt 2 three: six writer requests; two clean attempts judged.
    expect(write).toHaveBeenCalledTimes(6);
    expect(judge).toHaveBeenCalledTimes(2);
    expect(result.writer).toEqual({ requests: 6, inputTokens: 6_000, outputTokens: 30_000 });
    expect(result.judge).toEqual({ requests: 2, inputTokens: 4_000, outputTokens: 600 });
    expect(result.attempts.map((attempt) => attempt.rounds.map((round) => round.faults))).toEqual([
      [0],
      [1, 0],
      [1, 1, 1],
    ]);
    expect(result.attempts.map((attempt) => attempt.clean)).toEqual([true, true, false]);

    // A repair carries the earlier answer and the faults, grouped the way the prototype grouped them, with where they were seen.
    const repair = asked.find((request) => request.attempt === 1 && request.round === 1);
    expect(repair?.repair?.previous.code).toBe('BAD 1a');
    expect(repair?.repair?.faultLines).toBe('- text/text: "a" over "b" (paragraph 3)');
    expect(asked.find((request) => request.attempt === 0)?.repair).toBeUndefined();
    // Every request has the same examples: the two nearest, nearest first.
    expect(new Set(asked.map((request) => request.examples.map((e) => e.key).join()))).toEqual(new Set(['near,far']));
  });

  it('shows the judge one picture per paragraph, in order, never a state only a control reaches, with the paragraph’s own words', async () => {
    const { write } = scriptedWriter({ 0: ['clean'] });
    const judge = vi.fn((): Promise<JudgeOutcome> =>
      Promise.resolve({ kind: 'judged', verdict: verdict(8), usage: usage() }),
    );
    await makeLivePicture(dependencies({ write, judge }), sample(4), { best: 1, rounds: 0 }, never);
    const [[request]] = judge.mock.calls as unknown as [[JudgeRequest]];
    expect(request.pictures.map((picture) => picture.label)).toEqual([
      'Paragraph 1',
      'Paragraph 3',
      'Paragraph 4',
      'Paragraph 5',
    ]);
    expect(request.pictures.map((picture) => picture.shot.state)).toEqual([0, 2, 3, 4]);
    expect(request.pictures[1]?.paragraph).toBe('Paragraph text 2.');
  });

  it('shows the judge at most eight pictures of a longer picture, the first and last among them', async () => {
    const { write } = scriptedWriter({ 0: ['clean'] });
    const judge = vi.fn((): Promise<JudgeOutcome> =>
      Promise.resolve({ kind: 'judged', verdict: verdict(8), usage: usage() }),
    );
    await makeLivePicture(dependencies({ write, judge }), sample(13), { best: 1, rounds: 0 }, never);
    const [[request]] = judge.mock.calls as unknown as [[JudgeRequest]];
    expect(request.pictures).toHaveLength(8);
    expect(request.pictures[0]?.label).toBe('Paragraph 1');
    expect(request.pictures.at(-1)?.label).toBe('Paragraph 14');
  });

  it('leaves the fixed picture when the best judged total is under the gate, and says so', async () => {
    const { write } = scriptedWriter({ 0: ['clean a'], 1: ['clean b'] });
    const judge = vi.fn((request: JudgeRequest): Promise<JudgeOutcome> =>
      Promise.resolve({ kind: 'judged', verdict: verdict(request.attempt === 0 ? 5 : 4), usage: usage() }),
    );
    const result = await makeLivePicture(dependencies({ write, judge }), sample(), { best: 2, rounds: 1 }, never);
    expect(result.decision).toBe('below_gate');
    expect(result.winner?.verdict.total).toBe(5);
    expect(result.why).toBe('the best judged total was 5 of 10, below the gate of 6: the fixed picture stays');
  });

  it('breaks a tie between attempts for the earlier one', async () => {
    const { write } = scriptedWriter({ 0: ['clean a'], 1: ['clean b'] });
    const result = await makeLivePicture(dependencies({ write }), sample(), { best: 2, rounds: 0 }, never);
    expect(result.decision).toBe('store');
    expect(result.winner?.attempt).toBe(0);
  });

  it('stores nothing when no attempt ends clean, and sends no judge a program that failed the checker', async () => {
    const { write } = scriptedWriter({ 0: ['BAD 0', 'BAD 0', 'BAD 0'], 1: ['BAD 1', 'BAD 1', 'BAD 1'] });
    const deps = dependencies({ write });
    const result = await makeLivePicture(deps, sample(), { best: 2, rounds: 2 }, never);
    expect(result.decision).toBe('no_clean_attempt');
    expect(result.winner).toBeUndefined();
    expect(result.why).toBe('no attempt passed the checker (the fewest faults left: 1): the fixed picture stays');
    expect(deps.judge).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledTimes(6);
  });

  it('refuses a program the store-time check would, before it runs, and sends the reason back as a fault', async () => {
    const { write, asked } = scriptedWriter({ 0: ['fetch("https://x.test")', 'clean'] });
    const deps = dependencies({ write });
    const result = await makeLivePicture(deps, sample(), { best: 1, rounds: 1 }, never);
    expect(result.attempts[0]?.rounds[0]).toMatchObject({
      result: 'program_check',
      faults: 1,
      kinds: { 'program-check': 1 },
    });
    expect(asked[1]?.repair?.faultLines).toMatch(/^- program check: .*fetch/u);
    // The refused program never reached the browser; the clean one did.
    expect(deps.check).toHaveBeenCalledTimes(1);
    expect(result.decision).toBe('store');
  });

  it('retries once a first request that gave nothing, with a new run, and ends the attempt when a repair gives nothing', async () => {
    const failed: WriteOutcome = { kind: 'failed', code: 'invalid_output', usage: usage(1, 500, 0), stop: false };
    const { write } = scriptedWriter({ 0: [failed, 'BAD', failed] });
    const result = await makeLivePicture(dependencies({ write }), sample(), { best: 1, rounds: 2 }, never);
    // failed, retried (BAD), repair failed: three requests, the attempt ends there.
    expect(write).toHaveBeenCalledTimes(3);
    expect(result.attempts[0]?.rounds.map((round) => round.result)).toEqual(['checked', 'invalid_output']);
    expect(result.decision).toBe('no_clean_attempt');
    expect(result.writer.requests).toBe(3);
  });

  it('stops every attempt when a cap is used up, and reports a run stopped, not a picture that failed', async () => {
    const stop: WriteOutcome = { kind: 'failed', code: 'budget_role_requests', usage: usage(0, 0, 0), stop: true };
    const { write } = scriptedWriter({ 0: ['clean'], 1: [stop], 2: ['BAD', 'clean'] });
    const deps = dependencies({ write });
    const result = await makeLivePicture(deps, sample(), { best: 3, rounds: 2 }, never);
    expect(result.stoppedBy).toBe('budget_role_requests');
    // Attempt 0 was already clean and is judged only if the run was not stopped before its turn.
    expect(['stopped', 'store', 'below_gate']).toContain(result.decision);
    const calls = write.mock.calls.length;
    expect(calls).toBeLessThanOrEqual(5);
    const alone = await makeLivePicture(
      dependencies({ write: vi.fn(() => Promise.resolve(stop)) }),
      sample(),
      { best: 3, rounds: 2 },
      never,
    );
    expect(alone.decision).toBe('stopped');
    expect(alone.why).toBe(
      'the run was stopped (budget_role_requests) before a picture was judged: the fixed picture stays',
    );
  });

  it('ends only its own attempt when an answer does not come in time: the others are checked and judged, and the late one is never resent', async () => {
    const late: WriteOutcome = { kind: 'failed', code: 'unknown', usage: usage(1, 0, 0), stop: false, unknown: true };
    // Attempt 0's first request is late (round 0, which would otherwise be retried), attempt 1 is late on its repair, attempt 2 is clean.
    const { write } = scriptedWriter({ 0: [late], 1: ['BAD 1', late], 2: ['clean 2'] });
    const judge = vi.fn((): Promise<JudgeOutcome> =>
      Promise.resolve({ kind: 'judged', verdict: verdict(8), usage: usage(1, 2_000, 300) }),
    );
    const result = await makeLivePicture(dependencies({ write, judge }), sample(), { best: 3, rounds: 2 }, never);
    expect(result.decision).toBe('store');
    expect(result.stoppedBy).toBeUndefined();
    expect(result.winner?.attempt).toBe(2);
    // Attempt 0: the one request, not retried; attempt 1: the program and the late repair; attempt 2: one.
    expect(write).toHaveBeenCalledTimes(4);
    expect(result.attempts[0]?.rounds.map((round) => round.result)).toEqual(['unknown']);
    expect(result.attempts[1]?.rounds.map((round) => round.result)).toEqual(['checked', 'unknown']);
    expect(judge).toHaveBeenCalledTimes(1);
  });

  it('says so when every attempt ended on a late answer, and stops nothing', async () => {
    const late: WriteOutcome = { kind: 'failed', code: 'unknown', usage: usage(1, 0, 0), stop: false, unknown: true };
    const result = await makeLivePicture(
      dependencies({ write: vi.fn(() => Promise.resolve(late)) }),
      sample(),
      { best: 3, rounds: 2 },
      never,
    );
    expect(result.decision).toBe('no_clean_attempt');
    expect(result.stoppedBy).toBeUndefined();
    expect(result.why).toContain('3 attempts ended on an answer that did not come in time and was never resent');
  });

  it('counts distinct faults apart from the places they were seen at, so one text too small in a picture of 12 states is one', async () => {
    const many: Fault[] = ['light', 'dark'].flatMap((scheme) =>
      Array.from({ length: 45 }, (_, index) => ({
        kind: 'small' as const,
        text: 'small: "Label" is size 12, the least is 13',
        scheme: scheme as 'light' | 'dark',
        place: { state: Math.floor(index / 4), offset: (index % 4) / 4 },
      })),
    );
    const { write } = scriptedWriter({ 0: ['BAD'] });
    const result = await makeLivePicture(
      dependencies({ write, check: vi.fn(() => Promise.resolve(faulty(many))) }),
      sample(),
      { best: 1, rounds: 0 },
      never,
    );
    expect(result.attempts[0]?.rounds[0]).toMatchObject({
      faults: 90,
      kinds: { small: 90 },
      distinct: 1,
      distinctKinds: { small: 1 },
    });
  });

  it('shows an observer every round and every judgement, and a failing observer never fails the run', async () => {
    const { write } = scriptedWriter({ 0: ['BAD 0', 'clean 0'] });
    const rounds: RoundSeen[] = [];
    const judgements: JudgementSeen[] = [];
    const lines: string[] = [];
    const result = await makeLivePicture(
      dependencies({
        write,
        progress: (line) => lines.push(line),
        observe: {
          round: (seen) => {
            rounds.push(seen);
          },
          judgement: (seen) => {
            judgements.push(seen);
            throw new Error('disk full');
          },
        },
      }),
      sample(),
      { best: 1, rounds: 1 },
      never,
    );
    expect(result.decision).toBe('store');
    expect(rounds.map((seen) => [seen.attempt, seen.round, seen.answer.code, seen.faults.length])).toEqual([
      [0, 0, 'BAD 0', 1],
      [0, 1, 'clean 0', 0],
    ]);
    expect([...(rounds[0]?.paragraphStates ?? [])]).toEqual([0, 2, 3, 4]);
    expect(rounds[1]?.shots).toHaveLength(5);
    expect(judgements).toHaveLength(1);
    expect(judgements[0]?.pictures.map((picture) => picture.label)).toEqual([
      'Paragraph 1',
      'Paragraph 3',
      'Paragraph 4',
      'Paragraph 5',
    ]);
    expect(lines).toContain('could not save what was written (the run goes on)');
  });

  it('reports attempts that ended clean but could not be judged, and what the judge said', async () => {
    const { write } = scriptedWriter({ 0: ['clean'] });
    const judge = vi.fn((): Promise<JudgeOutcome> =>
      Promise.resolve({ kind: 'not_judged', code: 'verdict_unreadable', usage: usage(1, 2_000, 100), stop: false }),
    );
    const result = await makeLivePicture(dependencies({ write, judge }), sample(), { best: 1, rounds: 0 }, never);
    expect(result.decision).toBe('not_judged');
    expect(result.attempts[0]?.notJudged).toBe('verdict_unreadable');
    expect(result.judge.requests).toBe(1);
  });

  it('ends the run, and starts no more requests, when the checker cannot run', async () => {
    const { write } = scriptedWriter({ 0: ['clean'], 1: ['clean'] });
    const check = vi.fn(() => Promise.reject(new Error('no chrome')));
    const result = await makeLivePicture(dependencies({ write, check }), sample(), { best: 2, rounds: 2 }, never);
    expect(result.decision).toBe('stopped');
    expect(result.stoppedBy).toBe('checker_failed');
    expect(result.attempts[0]?.rounds[0]?.result).toBe('checker_failed');
  });

  it('runs the checker one program at a time, since it starts a browser', async () => {
    const { write } = scriptedWriter({ 0: ['clean 0'], 1: ['clean 1'], 2: ['clean 2'] });
    let running = 0;
    let most = 0;
    const check = vi.fn(async (request: CheckRequest): Promise<CheckResult> => {
      running += 1;
      most = Math.max(most, running);
      await new Promise((resolve) => setTimeout(resolve, 15));
      running -= 1;
      return clean(request.states.length);
    });
    await makeLivePicture(dependencies({ write, check }), sample(), { best: 3, rounds: 0 }, never);
    expect(check).toHaveBeenCalledTimes(3);
    expect(most).toBe(1);
  });

  it('gives the checker what the reader’s frame gets: every state in order, the picture’s id as the seed and screenshots asked for', async () => {
    const { write } = scriptedWriter({ 0: ['clean'] });
    const check = vi.fn((request: CheckRequest) => Promise.resolve(clean(request.states.length)));
    await makeLivePicture(dependencies({ write, check }), sample(), { best: 1, rounds: 0 }, never);
    const [[request]] = check.mock.calls as unknown as [[CheckRequest]];
    expect(request.states).toEqual([{ upTo: 1 }, { upTo: 2 }, { upTo: 3 }, { upTo: 4 }, { upTo: 5 }]);
    expect(request.seed).toBe('p1');
    expect(request.shots).toBe(true);
    expect(request.program).toBe('clean');
  });

  it('bounds what one command may ask for', () => {
    expect(boundedOptions({ best: 99, rounds: 99 })).toEqual({ best: MAX_BEST, rounds: MAX_ROUNDS });
    expect(boundedOptions({ best: 0, rounds: -3 })).toEqual({ best: 1, rounds: 0 });
    expect(boundedOptions({ best: 2.9, rounds: 1.9 })).toEqual({ best: 2, rounds: 1 });
  });
});
