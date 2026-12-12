import { describe, expect, it, vi } from 'vitest';
import type { Fault } from '../../domain/live-picture/faults.js';
import { LIVE_PICTURE_GATE, type Verdict } from '../../domain/live-picture/judge.js';
import type { LibraryExample, WriteSample } from '../../domain/live-picture/request.js';
import {
  boundedOptions,
  makeLivePicture,
  MAX_BEST,
  MAX_ROUNDS,
  requestBounds,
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
    // The judge-fix round is off here (it has its own tests below).
    const result = await makeLivePicture(
      dependencies({ write, judge }),
      sample(),
      { best: 2, rounds: 1, judgeFix: false },
      never,
    );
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
    expect(boundedOptions({ best: 99, rounds: 99 })).toEqual({ best: MAX_BEST, rounds: MAX_ROUNDS, judgeFix: true });
    expect(boundedOptions({ best: 0, rounds: -3 })).toEqual({ best: 1, rounds: 0, judgeFix: true });
    expect(boundedOptions({ best: 2.9, rounds: 1.9, judgeFix: false })).toEqual({
      best: 2,
      rounds: 1,
      judgeFix: false,
    });
  });

  it('says the most requests a make can send, with and without the judge-fix round', () => {
    // Default: best 3, 2 repairs. Attempts: 3 x (1 + 2) = 9 writer requests (12 when each first request is resent once); the round adds 1 + 2.
    expect(requestBounds({ best: 3, rounds: 2, judgeFix: false })).toEqual({
      writer: 9,
      writerWithResends: 12,
      judge: 3,
    });
    expect(requestBounds({ best: 3, rounds: 2 })).toEqual({ writer: 12, writerWithResends: 15, judge: 4 });
    expect(requestBounds({ best: 1, rounds: 0 })).toEqual({ writer: 2, writerWithResends: 3, judge: 2 });
    expect(requestBounds({ best: 99, rounds: 99 })).toEqual({ writer: 5 * 5 + 5, writerWithResends: 35, judge: 6 });
  });
});

/** The text of a program is in its screenshots here, so the judge fake can tell which program it is looking at. */
const encoder = new TextEncoder();
const codeOfShots = (request: JudgeRequest): string =>
  new TextDecoder().decode(request.pictures[0]?.shot.bytes ?? new Uint8Array());
const checkEmbeddingProgram = vi.fn((request: CheckRequest): Promise<CheckResult> =>
  Promise.resolve(
    request.program.includes('BAD')
      ? faulty([fault()])
      : {
          ...clean(request.states.length),
          shots: Array.from({ length: request.states.length }, (_, state) => ({
            state,
            mediaType: 'image/jpeg' as const,
            bytes: encoder.encode(request.program),
          })),
        },
  ),
);

/** A judge that scores a program by its text; the fixes it names are the same for every program. */
const judgeByProgram = (totals: Record<string, number>, fixes: readonly string[] = ['Fix one.', 'Fix two.']) =>
  vi.fn((request: JudgeRequest): Promise<JudgeOutcome> =>
    Promise.resolve({
      kind: 'judged',
      verdict: {
        scores: { mechanism: 1, labels: 1, follows: 1, readable: 1, plate: 1 },
        total: totals[codeOfShots(request)] ?? 0,
        fixes,
      },
      usage: usage(1, 2_000, 300),
    }),
  );

/** A writer that answers the attempts' requests from `attempts` (per attempt, in order) and the judge-fix round's from `fix`, and records both. */
function fixScriptedWriter(
  attempts: Record<number, readonly (string | WriteOutcome)[]>,
  fix: readonly (string | WriteOutcome)[],
) {
  const asked: WriteRequest[] = [];
  const calls = new Map<number, number>();
  let fixCalls = 0;
  const answer = (next: string | WriteOutcome | undefined): WriteOutcome =>
    next === undefined
      ? { kind: 'failed', code: 'script_ended', usage: usage(1, 0, 0), stop: false }
      : typeof next === 'string'
        ? { kind: 'written', answer: { code: next, title: `t ${next}` }, usage: usage() }
        : next;
  const write = vi.fn((request: WriteRequest): Promise<WriteOutcome> => {
    asked.push(request);
    if (request.judgeFix !== undefined) {
      fixCalls += 1;
      return Promise.resolve(answer(fix[fixCalls - 1]));
    }
    const call = calls.get(request.attempt) ?? 0;
    calls.set(request.attempt, call + 1);
    return Promise.resolve(answer(attempts[request.attempt]?.[call]));
  });
  return { write, asked };
}

const withChecker = (over: Partial<MakeDependencies> & Pick<MakeDependencies, 'write' | 'judge'>): MakeDependencies =>
  dependencies({ check: checkEmbeddingProgram, ...over });

describe('the judge-fix round (Q44 A)', () => {
  it('sends the best judged program with its scores and the judge’s fixes in one request, and goes on with the new program when it scores higher', async () => {
    const { write, asked } = fixScriptedWriter({ 0: ['clean a'] }, ['clean b']);
    const judge = judgeByProgram({ 'clean a': 5, 'clean b': 8 });
    const result = await makeLivePicture(withChecker({ write, judge }), sample(), { best: 1, rounds: 2 }, never);

    // The attempt's request, then the one judge-fix request: nothing else.
    expect(asked).toHaveLength(2);
    expect(asked[0]?.judgeFix).toBeUndefined();
    const request = asked[1];
    expect(request?.repair).toBeUndefined();
    expect(request?.judgeFix).toEqual({
      judged: { code: 'clean a', title: 't clean a' },
      scores: { mechanism: 1, labels: 1, follows: 1, readable: 1, plate: 1 },
      total: 5,
      fixes: ['Fix one.', 'Fix two.'],
    });
    // The same picture and the same examples as the attempt's own requests.
    expect(request?.sample).toBe(asked[0]?.sample);
    expect(request?.examples.map((e) => e.key)).toEqual(asked[0]?.examples.map((e) => e.key));

    expect(result.decision).toBe('store');
    expect(result.winner).toMatchObject({ attempt: 0, source: 'judge-fix', round: 0 });
    expect(result.winner?.answer.code).toBe('clean b');
    expect(result.winner?.verdict.total).toBe(8);
    expect(result.why).toContain('judge-fix round');
    expect(result.judgeFix).toMatchObject({
      requested: true,
      why: 'better',
      kept: 'judge-fix',
      clean: true,
      fixes: 2,
      earlier: { attempt: 0, total: 5 },
      judged: { total: 8 },
    });
    expect(result.judgeFix.rounds.map((round) => round.faults)).toEqual([0]);
    // The totals hold the round's requests, and the round has its own share.
    expect(result.writer.requests).toBe(2);
    expect(result.judge.requests).toBe(2);
    expect(result.judgeFix.writer).toEqual({ requests: 1, inputTokens: 1_000, outputTokens: 5_000 });
    expect(result.judgeFix.judge).toEqual({ requests: 1, inputTokens: 2_000, outputTokens: 300 });
  });

  it('keeps the earlier program when the new one is clean but scores lower, or the same', async () => {
    for (const newTotal of [4, 5]) {
      const { write } = fixScriptedWriter({ 0: ['clean a'] }, ['clean b']);
      const judge = judgeByProgram({ 'clean a': 5, 'clean b': newTotal });
      const result = await makeLivePicture(withChecker({ write, judge }), sample(), { best: 1, rounds: 1 }, never);
      expect(result.decision).toBe('below_gate');
      expect(result.winner).toMatchObject({ attempt: 0, source: 'attempt' });
      expect(result.winner?.answer.code).toBe('clean a');
      expect(result.judgeFix).toMatchObject({ requested: true, why: 'not_better', kept: 'earlier', clean: true });
      expect(result.judgeFix.judged?.total).toBe(newTotal);
      expect(result.why).toContain('its program did not score higher, so the earlier one was kept');
    }
  });

  it('goes on with a clean new program that scores higher even when it is still under the gate: the gate is applied to the winner', async () => {
    const { write } = fixScriptedWriter({ 0: ['clean a'] }, ['clean b']);
    const judge = judgeByProgram({ 'clean a': 3, 'clean b': 5 });
    const result = await makeLivePicture(withChecker({ write, judge }), sample(), { best: 1, rounds: 0 }, never);
    expect(result.decision).toBe('below_gate');
    expect(result.winner).toMatchObject({ source: 'judge-fix' });
    expect(result.winner?.verdict.total).toBe(5);
  });

  it('keeps the earlier program, and says so, when the new program still has faults after the repairs', async () => {
    const { write, asked } = fixScriptedWriter({ 0: ['clean a'] }, ['BAD f0', 'BAD f1', 'BAD f2']);
    const judge = judgeByProgram({ 'clean a': 5 });
    const lines: string[] = [];
    const result = await makeLivePicture(
      withChecker({ write, judge, progress: (line) => lines.push(line) }),
      sample(),
      { best: 1, rounds: 2 },
      never,
    );
    // One fix request and its two repairs, bounded by `rounds`: then the round ends.
    expect(asked.filter((request) => request.judgeFix !== undefined)).toHaveLength(3);
    // A repair of the round's answer carries the checker's faults for that answer AND the judge's fixes, which are still asked.
    const repair = asked[2];
    expect(repair?.repair?.previous.code).toBe('BAD f0');
    expect(repair?.repair?.faultLines).toBe('- text/text: "a" over "b" (paragraph 3)');
    expect(repair?.judgeFix?.fixes).toEqual(['Fix one.', 'Fix two.']);
    expect(repair?.judgeFix?.judged.code).toBe('clean a');
    expect(result.judgeFix).toMatchObject({ requested: true, why: 'not_clean', kept: 'earlier', clean: false });
    expect(result.judgeFix.judged).toBeUndefined();
    expect(result.judgeFix.rounds.map((round) => round.faults)).toEqual([1, 1, 1]);
    // The new program was never judged: one judge request, the attempt's.
    expect(judge).toHaveBeenCalledTimes(1);
    expect(result.decision).toBe('below_gate');
    expect(result.winner).toMatchObject({ source: 'attempt' });
    expect(result.winner?.answer.code).toBe('clean a');
    expect(lines).toContain('judge-fix: the earlier program is kept (not_clean)');
    expect(result.writer.requests).toBe(4);
  });

  it('judges the new program when a repair of it ends clean, and a clean and higher one wins', async () => {
    const { write, asked } = fixScriptedWriter({ 0: ['clean a'] }, ['BAD f0', 'clean f1']);
    const judge = judgeByProgram({ 'clean a': 5, 'clean f1': 9 });
    const result = await makeLivePicture(withChecker({ write, judge }), sample(), { best: 1, rounds: 2 }, never);
    expect(asked.filter((request) => request.judgeFix !== undefined)).toHaveLength(2);
    expect(result.winner).toMatchObject({ source: 'judge-fix', round: 1 });
    expect(result.winner?.answer.code).toBe('clean f1');
    expect(result.decision).toBe('store');
    expect(result.judgeFix.rounds.map((round) => round.faults)).toEqual([1, 0]);
  });

  it('keeps the earlier program when nothing usable comes back, and never resends the round’s request', async () => {
    const invalid: WriteOutcome = { kind: 'failed', code: 'invalid_output', usage: usage(1, 500, 0), stop: false };
    const { write } = fixScriptedWriter({ 0: ['clean a'] }, [invalid, 'clean b']);
    const result = await makeLivePicture(
      withChecker({ write, judge: judgeByProgram({ 'clean a': 5, 'clean b': 9 }) }),
      sample(),
      { best: 1, rounds: 2 },
      never,
    );
    // The attempt's one request and the round's one request: the attempt's first-request resend is not given to the round.
    expect(write).toHaveBeenCalledTimes(2);
    expect(result.judgeFix).toMatchObject({ requested: true, why: 'no_answer', kept: 'earlier', clean: false });
    expect(result.judgeFix.rounds.map((round) => round.result)).toEqual(['invalid_output']);
    expect(result.winner?.answer.code).toBe('clean a');
  });

  it('ends the round on a refused admission like any other refusal, keeps the earlier program and says the run was stopped', async () => {
    const refused: WriteOutcome = { kind: 'failed', code: 'budget_role_requests', usage: usage(0, 0, 0), stop: true };
    const { write } = fixScriptedWriter({ 0: ['clean a'] }, [refused, 'clean b']);
    const result = await makeLivePicture(
      withChecker({ write, judge: judgeByProgram({ 'clean a': 5, 'clean b': 9 }) }),
      sample(),
      { best: 1, rounds: 2 },
      never,
    );
    expect(write).toHaveBeenCalledTimes(2);
    expect(result.stoppedBy).toBe('budget_role_requests');
    expect(result.decision).toBe('below_gate');
    expect(result.winner?.answer.code).toBe('clean a');
    expect(result.judgeFix).toMatchObject({ requested: true, why: 'no_answer', kept: 'earlier' });
  });

  it('keeps the earlier program when the new one cannot be judged', async () => {
    const { write } = fixScriptedWriter({ 0: ['clean a'] }, ['clean b']);
    const judge = vi.fn((request: JudgeRequest): Promise<JudgeOutcome> =>
      Promise.resolve(
        codeOfShots(request) === 'clean a'
          ? { kind: 'judged', verdict: { ...verdict(5), fixes: ['Fix one.'] }, usage: usage() }
          : { kind: 'not_judged', code: 'verdict_unreadable', usage: usage(1, 2_000, 100), stop: false },
      ),
    );
    const result = await makeLivePicture(withChecker({ write, judge }), sample(), { best: 1, rounds: 0 }, never);
    expect(result.judgeFix).toMatchObject({ requested: true, why: 'not_judged', kept: 'earlier', clean: true });
    expect(result.winner?.answer.code).toBe('clean a');
    expect(result.judge.requests).toBe(2);
  });

  it('asks the round for the best judged attempt of several, the earlier one on a tie', async () => {
    const { write, asked } = fixScriptedWriter({ 0: ['clean a0'], 1: ['clean a1'], 2: ['clean a2'] }, ['clean f']);
    const judge = judgeByProgram({ 'clean a0': 4, 'clean a1': 5, 'clean a2': 5, 'clean f': 6 });
    const result = await makeLivePicture(withChecker({ write, judge }), sample(), { best: 3, rounds: 0 }, never);
    const request = asked.find((entry) => entry.judgeFix !== undefined);
    expect(request?.judgeFix?.judged.code).toBe('clean a1');
    expect(request?.attempt).toBe(1);
    expect(result.winner).toMatchObject({ attempt: 1, source: 'judge-fix' });
    expect(result.decision).toBe('store');
    expect(judge).toHaveBeenCalledTimes(4);
  });

  describe('is not asked', () => {
    it('when the best program already reaches the gate', async () => {
      const { write } = fixScriptedWriter({ 0: ['clean a'] }, ['clean b']);
      const result = await makeLivePicture(
        withChecker({ write, judge: judgeByProgram({ 'clean a': LIVE_PICTURE_GATE }) }),
        sample(),
        { best: 1, rounds: 2 },
        never,
      );
      expect(write).toHaveBeenCalledTimes(1);
      expect(result.judgeFix).toMatchObject({ requested: false, why: 'at_gate', rounds: [] });
      expect(result.decision).toBe('store');
      expect(result.winner?.source).toBe('attempt');
    });

    it('when the judge named no fixes', async () => {
      const { write } = fixScriptedWriter({ 0: ['clean a'] }, ['clean b']);
      const result = await makeLivePicture(
        withChecker({ write, judge: judgeByProgram({ 'clean a': 5 }, []) }),
        sample(),
        { best: 1, rounds: 2 },
        never,
      );
      expect(write).toHaveBeenCalledTimes(1);
      expect(result.judgeFix).toMatchObject({ requested: false, why: 'no_fixes' });
      expect(result.decision).toBe('below_gate');
    });

    it('when no attempt was judged (none ended clean)', async () => {
      const { write } = fixScriptedWriter({ 0: ['BAD 0'] }, ['clean b']);
      const result = await makeLivePicture(
        withChecker({ write, judge: judgeByProgram({}) }),
        sample(),
        { best: 1, rounds: 0 },
        never,
      );
      expect(write).toHaveBeenCalledTimes(1);
      expect(result.judgeFix).toMatchObject({ requested: false, why: 'no_judged_attempt' });
      expect(result.decision).toBe('no_clean_attempt');
    });

    it('when the run was stopped before it (a judge’s cap used up)', async () => {
      const { write } = fixScriptedWriter({ 0: ['clean a0'], 1: ['clean a1'] }, ['clean f']);
      const judge = vi.fn((request: JudgeRequest): Promise<JudgeOutcome> =>
        Promise.resolve(
          codeOfShots(request) === 'clean a0'
            ? { kind: 'judged', verdict: verdict(5), usage: usage() }
            : { kind: 'not_judged', code: 'budget_role_requests', usage: usage(0, 0, 0), stop: true },
        ),
      );
      const result = await makeLivePicture(withChecker({ write, judge }), sample(), { best: 2, rounds: 0 }, never);
      expect(write).toHaveBeenCalledTimes(2);
      expect(result.judgeFix).toMatchObject({ requested: false, why: 'stopped' });
      expect(result.stoppedBy).toBe('budget_role_requests');
    });

    it('with judge-fix off (`--judge-fix 0`): the old behaviour, exactly', async () => {
      const { write } = fixScriptedWriter({ 0: ['clean a'] }, ['clean b']);
      const judge = judgeByProgram({ 'clean a': 5, 'clean b': 9 });
      const result = await makeLivePicture(
        withChecker({ write, judge }),
        sample(),
        { best: 1, rounds: 2, judgeFix: false },
        never,
      );
      expect(write).toHaveBeenCalledTimes(1);
      expect(judge).toHaveBeenCalledTimes(1);
      expect(result.judgeFix).toMatchObject({ requested: false, why: 'off', rounds: [] });
      expect(result.decision).toBe('below_gate');
      expect(result.why).toBe('the best judged total was 5 of 10, below the gate of 6: the fixed picture stays');
    });
  });

  it('shows an observer the round’s requests and its judgement, marked as the judge-fix stage', async () => {
    const { write } = fixScriptedWriter({ 0: ['clean a'] }, ['BAD f0', 'clean f1']);
    const rounds: RoundSeen[] = [];
    const judgements: JudgementSeen[] = [];
    await makeLivePicture(
      withChecker({
        write,
        judge: judgeByProgram({ 'clean a': 5, 'clean f1': 7 }),
        observe: { round: (seen) => void rounds.push(seen), judgement: (seen) => void judgements.push(seen) },
      }),
      sample(),
      { best: 1, rounds: 2 },
      never,
    );
    expect(rounds.map((seen) => [seen.stage, seen.attempt, seen.round, seen.answer.code])).toEqual([
      [undefined, 0, 0, 'clean a'],
      ['judge-fix', 0, 0, 'BAD f0'],
      ['judge-fix', 0, 1, 'clean f1'],
    ]);
    expect(judgements.map((seen) => seen.stage)).toEqual([undefined, 'judge-fix']);
  });

  it('never sends more than the stated bound, at the default and at the most', async () => {
    // Every attempt needs all its requests to end clean (two repairs), is judged under the gate, and the round needs all of its requests too.
    for (const [best, rounds] of [
      [3, 2],
      [5, 4],
      [1, 0],
    ] as const) {
      const attempts = Object.fromEntries(
        Array.from({ length: best }, (_, attempt) => [
          attempt,
          [
            ...Array.from({ length: rounds }, (_, round) => `BAD ${String(attempt)}.${String(round)}`),
            `clean ${String(attempt)}`,
          ],
        ]),
      );
      const fix = [...Array.from({ length: rounds }, (_, round) => `BAD f${String(round)}`), 'clean fix'];
      const totals = Object.fromEntries(Array.from({ length: best }, (_, attempt) => [`clean ${String(attempt)}`, 5]));
      const { write } = fixScriptedWriter(attempts, fix);
      const judge = judgeByProgram({ ...totals, 'clean fix': 5 });
      const result = await makeLivePicture(withChecker({ write, judge }), sample(), { best, rounds }, never);
      const bound = requestBounds({ best, rounds });
      expect(write).toHaveBeenCalledTimes(bound.writer);
      expect(judge).toHaveBeenCalledTimes(bound.judge);
      expect(result.writer.requests).toBe(bound.writer);
      expect(result.judge.requests).toBe(bound.judge);
      expect(result.judgeFix.why).toBe('not_better');
    }
  });
});
