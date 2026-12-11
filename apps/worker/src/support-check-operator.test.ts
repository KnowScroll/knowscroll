import { describe, expect, it } from 'vitest';
import {
  parseSupportReplayTargets,
  replayExitCode,
  supportCheckReplayCommand,
  type SupportCheckReplayOptions,
} from './support-check-operator.js';

/**
 * The options of `content support-check-replay` are checked before anything else is touched: no configuration is read, no database is
 * opened and no model is called for a command that gives no cap, a bad cap, a bad limit or a bad date. A replay is paid for, so the cap is required.
 */
describe('content support-check-replay refuses what it cannot run, before touching anything', () => {
  const options = (over: Partial<SupportCheckReplayOptions>): SupportCheckReplayOptions => ({
    since: undefined,
    limit: undefined,
    maxRequests: '60',
    dispatchedBy: 'cli:ci',
    ...over,
  });
  async function run(over: Partial<SupportCheckReplayOptions>) {
    const printed: Record<string, unknown>[] = [];
    const code = await supportCheckReplayCommand(
      options(over),
      (line) => void printed.push(line),
      () => {
        throw new Error('CI: a refused command must not log or touch anything');
      },
    );
    return { code, printed };
  }

  it.each([
    ['no cap on spend', { maxRequests: undefined }],
    ['a cap that is not a whole number', { maxRequests: '6.5' }],
    ['a negative cap', { maxRequests: '-1' }],
    ['a cap above the most a replay may spend', { maxRequests: '1001' }],
    ['a limit of zero', { limit: '0' }],
    ['a limit above the most a replay reads', { limit: '501' }],
    ['a limit that is not a number', { limit: 'all' }],
    ['a date that is not an ISO date', { since: 'last week' }],
    ['an impossible date', { since: '2026-13-45' }],
  ] as const)('prints the usage and exits 2 for %s', async (_name, over) => {
    const { code, printed } = await run(over);
    expect(code).toBe(2);
    expect(printed).toEqual([
      {
        result: 'usage',
        usage: USAGE,
      },
    ]);
  });
});

const USAGE =
  'content support-check-replay [--since <ISO date>] [--limit <1-500>] --max-requests <0-1000> [--fail-on-partial] | content support-check-replay --assets <id[:revision],…> --max-requests <0-500> [--checker minimax|anthropic]';

/** The writer stage's check replayed on stored revisions (D-484) is refused the same way: nothing is read or called for a bad request. */
describe('content support-check-replay --assets refuses what it cannot run, before touching anything', () => {
  const A = '8a7d48fe-0397-4e00-91a8-b4700630880f';
  const run = async (over: Partial<SupportCheckReplayOptions>) => {
    const printed: Record<string, unknown>[] = [];
    const code = await supportCheckReplayCommand(
      { since: undefined, limit: undefined, maxRequests: '60', dispatchedBy: 'cli:ci', assets: A, ...over },
      (line) => void printed.push(line),
      () => {
        throw new Error('CI: a refused command must not log or touch anything');
      },
    );
    return { code, printed };
  };

  it.each([
    ['no cap on spend', { maxRequests: undefined }],
    ['a cap above the most it may spend', { maxRequests: '501' }],
    ['an asset that is not an id', { assets: 'seasons' }],
    ['an empty list', { assets: '' }],
    ['a revision that is not a whole number', { assets: `${A}:two` }],
    ['a revision of zero', { assets: `${A}:0` }],
    ['an unknown checker', { checker: 'gpt' }],
    ['a date, which belongs to the other replay', { since: '2026-12-01' }],
    ['a limit, which belongs to the other replay', { limit: '5' }],
    ['--fail-on-partial, which belongs to the other replay', { failOnPartial: true }],
  ] as const)('prints the usage and exits 2 for %s', async (_name, over) => {
    const { code, printed } = await run(over);
    expect(code).toBe(2);
    expect(printed).toEqual([{ result: 'usage', usage: USAGE }]);
  });

  it('reads an asset id, with or without the revision, at most sixty of them', () => {
    const B = '00000000-0000-4000-8000-0000000000b2';
    expect(parseSupportReplayTargets(`${A}, ${B}:3`)).toEqual([{ assetId: A }, { assetId: B, revision: 3 }]);
    expect(parseSupportReplayTargets(Array.from({ length: 60 }, () => A).join(','))).toHaveLength(60);
    expect(parseSupportReplayTargets(Array.from({ length: 61 }, () => A).join(','))).toBeUndefined();
    expect(parseSupportReplayTargets(`${A}:1:2`)).toBeUndefined();
    expect(parseSupportReplayTargets(A.toUpperCase())).toBeUndefined();
  });
});

describe('how a replay exits', () => {
  it('exits 0 when done, 2 when stopped, and for a partial measure 0 unless asked to fail on it', () => {
    expect(replayExitCode('done', false)).toBe(0);
    expect(replayExitCode('done', true)).toBe(0);
    expect(replayExitCode('stopped', false)).toBe(2);
    expect(replayExitCode('partial', false)).toBe(0);
    expect(replayExitCode('partial', true)).toBe(2);
  });
});
