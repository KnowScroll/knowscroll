import { describe, expect, it } from 'vitest';
import { checkClaimedMedia, checkCopiedBytes, checkProbedMedia, checkResult, type ResultExpectation } from './check.js';
import { CutroomV2ResultSchema, type CutroomV2Result } from './result.js';

const facts = [1, 2, 3, 4].map((n) => ({ id: `c${n}`, text: `Claim ${n}.` }));
const expected: ResultExpectation = {
  jobId: 'job-1',
  requestId: 'ks-ci-0',
  research: false,
  suppliedFacts: facts,
  fixture: false,
};

function good(): CutroomV2Result {
  return CutroomV2ResultSchema.parse({
    contract: 'cutroom-v2.reel-result.v1',
    id: 'job-1',
    request_id: 'ks-ci-0',
    status: 'done',
    approved: true,
    selected_cut: 1,
    template: 't',
    voice_model: 'v',
    cost_usd: 0.1,
    film_s: 30,
    mp4: {
      sha256: 'a'.repeat(64),
      bytes: 1000,
      width: 1080,
      height: 1920,
      fps: 30,
      audio_hz: 48000,
      channels: 2,
      duration_s: 30.02,
    },
    title: 'A title',
    question: 'q',
    answer: 'a',
    facts: [
      ...facts.map((fact) => ({ ...fact, source: 'supplied' })),
      { id: 'd1', text: 'Derived.', source: 'derived' },
    ],
    shots: [
      {
        n: 1,
        start_s: 0,
        end_s: 10,
        facts: ['c1'],
        lines: [{ who: 'narrator', text: 'One.', start_s: 0.3, end_s: 9 }],
      },
      {
        n: 2,
        start_s: 10,
        end_s: 20,
        facts: ['c2', 'd1'],
        lines: [{ who: 'narrator', text: 'Two.', start_s: 10.3, end_s: 19 }],
      },
      {
        n: 3,
        start_s: 20,
        end_s: 30,
        facts: [],
        lines: [{ who: 'narrator', text: 'Three.', start_s: 20.3, end_s: 29.9 }],
      },
    ],
    credits: '',
    review: null,
    blocking_fails: [],
  });
}

describe('checking a cutroom-v2 result', () => {
  it('passes a good result, including a shot that cites a derived fact and one that cites none', () => {
    expect(checkResult(good(), expected)).toEqual([]);
  });

  it.each([
    ['another job', { id: 'job-2' }, 'result_job_mismatch'],
    ['another request', { request_id: 'ks-ci-1' }, 'result_request_mismatch'],
    ['a job that failed', { status: 'failed' }, 'result_not_done'],
    ['a cut not approved', { approved: false }, 'result_not_approved'],
    ['a blocking gate', { blocking_fails: ['blank'] }, 'result_blocking_fails'],
    ['a title that is too long', { title: 'x'.repeat(241) }, 'result_title'],
  ] as const)('refuses %s', (_name, change, code) => {
    expect(checkResult({ ...good(), ...change } as CutroomV2Result, expected)).toContain(code);
  });

  it('holds the fact sheet to what was sent, but only for a factual order', () => {
    const changed = {
      ...good(),
      facts: good().facts.map((fact) => (fact.id === 'c2' ? { ...fact, text: 'Reworded.' } : fact)),
    };
    expect(checkResult(changed, expected)).toEqual(['fact_sheet_mismatch']);
    expect(checkResult(changed, { ...expected, research: true })).toEqual([]);
    expect(checkResult(changed, { ...expected, fixture: true })).toEqual([]);
  });

  it('accepts the subset of the supplied facts the story used, and nothing else (#930)', () => {
    const sheet = good().facts;
    const only = (keep: (fact: (typeof sheet)[number]) => boolean) => ({ ...good(), facts: sheet.filter(keep) });
    // A subset passes; so does a smaller one that still holds the cited facts.
    expect(
      checkResult(
        only((fact) => fact.id !== 'c4'),
        expected,
      ),
    ).toEqual([]);
    expect(
      checkResult(
        only((fact) => fact.id === 'c1' || fact.id === 'c2' || fact.source === 'derived'),
        expected,
      ),
    ).toEqual([]);
    // A fact that was never supplied.
    const extra = { id: 'c9', text: 'Claim 9.', source: 'supplied' };
    expect(checkResult({ ...good(), facts: [...sheet, extra] }, expected)).toEqual(['fact_sheet_mismatch']);
    // Duplicate id.
    expect(checkResult({ ...good(), facts: [...sheet, sheet[0]!] }, expected)).toEqual(['fact_sheet_mismatch']);
    // Another source on a supplied id, in a factual order.
    for (const source of ['reference', 'brief', 'general'])
      expect(
        checkResult(
          { ...good(), facts: sheet.map((fact) => (fact.id === 'c2' ? { ...fact, source } : fact)) },
          expected,
        ),
      ).toEqual(['fact_sheet_mismatch']);
    // No supplied fact at all.
    expect(
      checkResult(
        only((fact) => fact.source === 'derived'),
        expected,
      ),
    ).toContain('fact_sheet_mismatch');
    expect(checkResult({ ...good(), facts: [] }, expected)).toEqual(['fact_sheet_mismatch', 'shot_fact_unknown']);
    // Research and test cuts are not held to the sheet.
    expect(
      checkResult(
        only((fact) => fact.source === 'derived'),
        { ...expected, research: true },
      ),
    ).not.toContain('fact_sheet_mismatch');
  });

  it('finds shots that cite an unknown fact, leave a gap, overlap, end early or have no lines', () => {
    const shots = good().shots;
    expect(
      checkResult({ ...good(), shots: [{ ...shots[0]!, facts: ['zz'] }, shots[1]!, shots[2]!] }, expected),
    ).toEqual(['shot_fact_unknown']);
    expect(
      checkResult({ ...good(), shots: [shots[0]!, { ...shots[1]!, start_s: 10.5 }, shots[2]!] }, expected),
    ).toContain('shots_gap');
    expect(
      checkResult({ ...good(), shots: [{ ...shots[0]!, start_s: 0.5 }, shots[1]!, shots[2]!] }, expected),
    ).toContain('shots_start');
    expect(checkResult({ ...good(), shots: [shots[0]!, shots[1]!] }, expected)).toEqual(['shots_end']);
    expect(checkResult({ ...good(), shots: [{ ...shots[0]!, n: 2 }, shots[1]!, shots[2]!] }, expected)).toContain(
      'shots_numbering',
    );
    expect(checkResult({ ...good(), shots: [shots[0]!, { ...shots[1]!, lines: [] }, shots[2]!] }, expected)).toEqual([
      'shot_without_lines',
    ]);
    expect(
      checkResult(
        {
          ...good(),
          shots: [shots[0]!, { ...shots[1]!, lines: [{ who: ' ', text: 'x', start_s: 10.3, end_s: 12 }] }, shots[2]!],
        },
        expected,
      ),
    ).toEqual(['shot_without_lines']);
    expect(
      checkResult(
        {
          ...good(),
          shots: [shots[0]!, { ...shots[1]!, lines: [{ who: 'n', text: 'x', start_s: 10.3, end_s: 21 }] }, shots[2]!],
        },
        expected,
      ),
    ).toEqual(['line_outside_shot']);
  });

  it('accepts an old test cut that has no request id, only as a fixture', () => {
    const old = { ...good(), request_id: null };
    expect(checkResult(old, expected)).toContain('result_request_mismatch');
    expect(checkResult(old, { ...expected, fixture: true })).toEqual([]);
  });

  it('ignores a fixture’s verdict', () => {
    expect(
      checkResult({ ...good(), approved: false, blocking_fails: ['blank'] }, { ...expected, fixture: true }),
    ).toEqual([]);
  });
});

describe('publishing a cut the engine did not approve (D-517)', () => {
  const unapproved = { ...good(), approved: false, blocking_fails: ['blank'] } as CutroomV2Result;
  it('leaves out the two findings about the engine’s verdict when the world’s switch is on', () => {
    expect(checkResult(unapproved, expected)).toEqual(['result_not_approved', 'result_blocking_fails']);
    expect(checkResult(unapproved, { ...expected, publishUnapproved: true })).toEqual([]);
    expect(checkResult(unapproved, { ...expected, publishUnapproved: false })).toEqual([
      'result_not_approved',
      'result_blocking_fails',
    ]);
  });

  it('still refuses every other finding with the switch on', () => {
    const on = { ...expected, publishUnapproved: true };
    for (const [change, code] of [
      [{ id: 'job-2' }, 'result_job_mismatch'],
      [{ request_id: 'ks-ci-1' }, 'result_request_mismatch'],
      [{ status: 'failed' }, 'result_not_done'],
      [{ title: 'x'.repeat(241) }, 'result_title'],
      [{ facts: [] }, 'fact_sheet_mismatch'],
      [{ shots: [] }, 'shots_end'],
    ] as const)
      expect(checkResult({ ...unapproved, ...change } as CutroomV2Result, on), code).toContain(code);
    const shots = good().shots;
    expect(checkResult({ ...unapproved, shots: [shots[0]!, { ...shots[1]!, lines: [] }, shots[2]!] }, on)).toEqual([
      'shot_without_lines',
    ]);
  });

  it('does not change what is checked of the file', () => {
    expect(checkClaimedMedia(unapproved)).toEqual([]);
    expect(checkClaimedMedia({ ...unapproved, mp4: { ...unapproved.mp4, bytes: 64 * 1024 * 1024 + 1 } })).toEqual([
      'media_size',
    ]);
  });
});

describe('checking the file of a result', () => {
  it('refuses before copying what the result itself says is over 64 MiB or outside 20 to 120 seconds (D-486)', () => {
    expect(checkClaimedMedia(good())).toEqual([]);
    expect(checkClaimedMedia({ ...good(), mp4: { ...good().mp4, bytes: 64 * 1024 * 1024 + 1 } })).toEqual([
      'media_size',
    ]);
    for (const seconds of [119, 120])
      expect(checkClaimedMedia({ ...good(), film_s: seconds, mp4: { ...good().mp4, duration_s: seconds } })).toEqual(
        [],
      );
    for (const seconds of [120.001, 121])
      expect(checkClaimedMedia({ ...good(), film_s: seconds, mp4: { ...good().mp4, duration_s: seconds } })).toEqual([
        'media_profile_refused',
      ]);
    expect(checkClaimedMedia({ ...good(), film_s: 19, mp4: { ...good().mp4, duration_s: 19 } })).toEqual([
      'media_profile_refused',
    ]);
  });

  it('holds the copied bytes and the probed profile to the result', () => {
    expect(checkCopiedBytes(good(), { sha256: 'a'.repeat(64), size: 1000 })).toEqual([]);
    expect(checkCopiedBytes(good(), { sha256: 'b'.repeat(64), size: 1000 })).toEqual(['checksum_mismatch']);
    expect(checkCopiedBytes(good(), { sha256: 'a'.repeat(64), size: 999 })).toEqual(['checksum_mismatch']);
    const probe = { durationMs: 30_020, width: 1080, height: 1920, fps: 30.0004 };
    expect(checkProbedMedia(good(), probe)).toEqual([]);
    expect(checkProbedMedia(good(), { ...probe, width: 1000 })).toEqual(['media_profile_mismatch']);
    expect(checkProbedMedia(good(), { ...probe, fps: 25 })).toEqual(['media_profile_mismatch']);
    expect(checkProbedMedia(good(), { ...probe, durationMs: 30_400 })).toEqual(['media_duration_mismatch']);
  });
});
