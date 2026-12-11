import { describe, expect, it, vi, type Mock } from 'vitest';
import { readLivePictureMakeConfig } from '@knowscroll/backend/infrastructure/config';
import {
  LIVE_PICTURE_MAKE_USAGE,
  livePictureMakeCommand,
  openSession,
  sonnetDollars,
  type MakeSession,
  type Preflight,
} from './live-picture-make-operator.js';

/** The shapes of the session's reads, taken from the session so this file composes no adapter. */
type LivePictureSource = Awaited<ReturnType<MakeSession['readSource']>>;
type LivePictureCandidate = Awaited<ReturnType<MakeSession['listCandidates']>>['candidates'][number];

/**
 * `content live-picture candidates | make` with every port faked: the database, the writer, Chrome and the judge. No real model is called.
 * The keys below are fixtures with the right shape and open nothing.
 */
const asset = '0199f0a0-0000-7000-8000-000000000002';
const ENV = {
  KS_WORLD: 'dev',
  DATABASE_URL: 'postgres://nobody@127.0.0.1:1/none',
  KS_LIVE_PICTURES_ENABLED: '1',
  KS_LIVE_PICTURE_FRAME_DIR: '/nonexistent/web',
  KS_REASONING_PRODUCTION_ENABLED: '1',
  KS_REASONING_PROVIDER: 'minimax',
  MINIMAX_API_KEY: 'sk-cp-FIXTUREfixtureFIXTUREfixture0000',
  KS_SCROLL_WRITER_ANTHROPIC_ENABLED: '1',
  ANTHROPIC_API_KEY: 'sk-ant-FIXTUREfixtureFIXTUREfixture0000',
  KS_REASONING_LIVE_PICTURE_WRITER_REQUESTS_PER_DAY: '36',
  KS_REASONING_LIVE_PICTURE_WRITER_TOKENS_PER_DAY: '1200000',
};
const make = ['content', 'live-picture', 'make', '--asset', asset, '--revision', '2', '--picture', 'engine'];

const PROGRAM =
  'const a = kit.part("a", { d: kit.pen.rect(10, 10, 100, 50, 4) });\nkit.finish(240);\nonState(() => setNow("x"));';

/** The stored document the command reads: only what it reads is set. */
type StoredDocument = Extract<LivePictureSource, { kind: 'found' }>['document'];

const document = (shape = 'mechanism', kind = 'flow'): StoredDocument =>
  ({
    title: 'How an engine works',
    shape,
    pictures: [{ id: 'engine', kind, title: 'Strokes', steps: [{ id: 'a', label: 'Intake' }] }],
    sections: [
      {
        id: 's',
        title: 'All',
        beats: [1, 2, 3].map((n) => ({
          kind: 'plain',
          id: `b${String(n)}`,
          text: `Beat ${String(n)} of the engine.`,
          simple: 's',
          links: [],
          show: { picture: 'engine', state: { upTo: n } },
        })),
      },
    ],
  }) as unknown as StoredDocument;

interface Fakes {
  readonly session: MakeSession;
  readonly store: ReturnType<typeof vi.fn>;
  readonly write: ReturnType<typeof vi.fn>;
  readonly check: ReturnType<typeof vi.fn>;
  readonly judge: ReturnType<typeof vi.fn>;
  readonly preflight: ReturnType<typeof vi.fn>;
  readonly close: ReturnType<typeof vi.fn>;
  readonly opened: Mock<(settings: unknown) => void>;
}

function fakes(
  over: {
    source?: LivePictureSource;
    total?: number;
    preflight?: () => Promise<Preflight>;
    stored?: unknown;
    candidates?: readonly LivePictureCandidate[];
  } = {},
): Fakes {
  const usage = { requests: 1, inputTokens: 8_000, outputTokens: 9_000 };
  const write = vi.fn(() =>
    Promise.resolve({
      kind: 'written' as const,
      answer: { code: PROGRAM, title: 'The strokes', controls: 'Drag the piston' },
      usage,
    }),
  );
  const check = vi.fn((request: { states: readonly unknown[] }) =>
    Promise.resolve({
      faults: [],
      height: 260,
      shots: request.states.map((_, state) => ({
        state,
        mediaType: 'image/jpeg' as const,
        bytes: new Uint8Array([1]),
      })),
      fonts: 'real' as const,
      millis: 5,
      schemes: ['light', 'dark'] as const,
    }),
  );
  const judge = vi.fn(() =>
    Promise.resolve({
      kind: 'judged' as const,
      verdict: {
        scores: { mechanism: 2, labels: 1, follows: 2, readable: 1, plate: 1 },
        total: over.total ?? 7,
        fixes: ['enlarge the labels'],
      },
      usage: { requests: 1, inputTokens: 3_000, outputTokens: 400 },
    }),
  );
  const preflight = vi.fn(
    over.preflight ?? (() => Promise.resolve({ ok: true as const, millis: 900, fonts: 'real' as const })),
  );
  const store = vi.fn(() =>
    Promise.resolve(over.stored ?? { kind: 'stored' as const, id: 'row-1', replaced: undefined }),
  );
  const close = vi.fn(() => Promise.resolve());
  const session: MakeSession = {
    listCandidates: (limit) =>
      Promise.resolve({
        candidates: (over.candidates ?? []).slice(0, limit),
        unreadable: 0,
      }),
    readSource: () => Promise.resolve(over.source ?? { kind: 'found', document: document() }),
    store: store as unknown as MakeSession['store'],
    generator: () => ({
      write: write,
      check: check,
      judge: judge,
      preflight: preflight,
      writerModel: 'MiniMax-M3.1-Flash',
      judgeModel: 'claude-sonnet-5-5',
    }),
    close,
  };
  return { session, store, write, check, judge, preflight, close, opened: vi.fn<(settings: unknown) => void>() };
}

async function run(argv: readonly string[], env: Record<string, string | undefined>, fake: Fakes = fakes()) {
  const printed: Record<string, unknown>[] = [];
  const code = await livePictureMakeCommand(
    argv,
    (result) => printed.push(result),
    () => undefined,
    {
      source: 'cli:test',
      env: env,
      progress: () => undefined,
      open: (config) => {
        fake.opened(config.livePictures);
        return Promise.resolve(fake.session);
      },
    },
  );
  return { code, printed, ...fake };
}

describe('content live-picture candidates', () => {
  const candidates: LivePictureCandidate[] = [
    {
      assetId: asset,
      revision: 2,
      pictureId: 'engine',
      scrollTitle: 'How an engine works',
      pictureTitle: 'Strokes',
      kind: 'flow',
      beats: 5,
      program: 'none',
    },
    {
      assetId: asset.replace('2', '3'),
      revision: 1,
      pictureId: 'loop',
      scrollTitle: 'A loop',
      pictureTitle: 'Loop',
      kind: 'cycle',
      beats: 3,
      program: 'ready',
    },
  ];

  it('lists the pictures, whether a program is stored, and honours --limit; it reads only', async () => {
    const all = await run(['content', 'live-picture', 'candidates'], ENV, fakes({ candidates }));
    expect(all.code).toBe(0);
    expect(all.printed).toEqual([{ command: 'content live-picture candidates', count: 2, unreadable: 0, candidates }]);
    const one = await run(['content', 'live-picture', 'candidates', '--limit', '1'], ENV, fakes({ candidates }));
    expect(one.printed[0]).toMatchObject({ count: 1 });
    expect(all.write).not.toHaveBeenCalled();
    expect(all.store).not.toHaveBeenCalled();
    expect(all.close).toHaveBeenCalledTimes(1);
  });

  it('refuses options of another command, and a limit out of range', async () => {
    for (const argv of [
      ['content', 'live-picture', 'candidates', '--limit', '0'],
      ['content', 'live-picture', 'candidates', '--limit', '501'],
      ['content', 'live-picture', 'candidates', '--asset', asset],
      ['content', 'live-picture', 'candidates', '--dry-run'],
      ['content', 'live-picture', 'candidates', '--best', '2'],
    ])
      expect(await run(argv, ENV)).toMatchObject({
        code: 2,
        printed: [{ result: 'usage', usage: LIVE_PICTURE_MAKE_USAGE }],
      });
  });
});

describe('content live-picture make: what it refuses before it spends', () => {
  it('needs exactly its options, in range', async () => {
    for (const argv of [
      ['content', 'live-picture', 'make'],
      [...make.slice(0, 5), '--picture', 'engine'],
      ['content', 'live-picture', 'make', '--asset', 'nope', '--revision', '2', '--picture', 'engine'],
      ['content', 'live-picture', 'make', '--asset', asset, '--revision', '0', '--picture', 'engine'],
      ['content', 'live-picture', 'make', '--asset', asset, '--revision', '2', '--picture', ' '],
      [...make, '--best', '6'],
      [...make, '--best', '0'],
      [...make, '--rounds', '5'],
      [...make, '--rounds', '-1'],
      [...make, '--limit', '3'],
      [...make, '--wat'],
      ['content', 'live-picture', 'mend'],
    ])
      expect(await run(argv, ENV)).toMatchObject({ code: 2, printed: [{ result: 'usage' }] });
  });

  it('is refused outside dev, ci and local and where the switch is off, naming the settings and no value', async () => {
    for (const [env, problem] of [
      [{ ...ENV, KS_WORLD: 'stage' }, 'KS_WORLD: live_pictures_refused_in_this_world'],
      [{ ...ENV, KS_WORLD: 'live' }, 'KS_WORLD: operator_command_refused_in_this_world'],
      [{ ...ENV, KS_LIVE_PICTURES_ENABLED: undefined }, 'KS_LIVE_PICTURES_ENABLED: not_enabled'],
      [{ ...ENV, KS_LIVE_PICTURE_FRAME_DIR: undefined }, 'KS_LIVE_PICTURE_FRAME_DIR: missing'],
    ] as const) {
      const fake = fakes();
      const out = await run(make, env, fake);
      expect(out.code).toBe(2);
      expect(out.printed[0]).toMatchObject({ result: 'refused', code: 'configuration' });
      expect((out.printed[0] as { problems: string[] }).problems).toContain(problem);
      expect(JSON.stringify(out.printed)).not.toContain('sk-cp-');
      expect(fake.opened).not.toHaveBeenCalled();
      expect(fake.write).not.toHaveBeenCalled();
    }
  });

  it.each([
    [
      'writer cap off',
      {
        KS_REASONING_LIVE_PICTURE_WRITER_REQUESTS_PER_DAY: undefined,
        KS_REASONING_LIVE_PICTURE_WRITER_TOKENS_PER_DAY: undefined,
      },
      'live_picture_writer_off',
    ],
    ['no Anthropic provider', { KS_SCROLL_WRITER_ANTHROPIC_ENABLED: '0' }, 'judge_unavailable'],
    ['no MiniMax provider', { KS_REASONING_PROVIDER: 'none' }, 'writer_unavailable'],
    ['production off', { KS_REASONING_PRODUCTION_ENABLED: '0' }, 'production_disabled'],
  ])('says why when the world cannot spend: %s', async (_name, change, code) => {
    const fake = fakes();
    const out = await run(make, { ...ENV, ...change }, fake);
    expect(out).toMatchObject({
      code: 2,
      printed: [{ command: 'content live-picture make', result: 'refused', code }],
    });
    expect(fake.preflight).not.toHaveBeenCalled();
    expect(fake.write).not.toHaveBeenCalled();
  });

  const refusedSources: [string, LivePictureSource, string][] = [
    ['a revision that is not the one served', { kind: 'refused', reason: 'not_served' }, 'not_served'],
    ['a revision that does not exist', { kind: 'refused', reason: 'revision_not_found' }, 'revision_not_found'],
    ['a Scroll that is not a mechanism', { kind: 'found', document: document('argument') }, 'not_a_mechanism'],
    [
      'a picture of a kind a program does not draw',
      { kind: 'found', document: document('mechanism', 'statement') },
      'picture_kind_not_live',
    ],
  ];
  it.each(refusedSources)('refuses %s', async (_name, source, code) => {
    const fake = fakes({ source });
    const out = await run(make, ENV, fake);
    expect(out).toMatchObject({ code: 2, printed: [{ result: 'refused', code }] });
    expect(fake.write).not.toHaveBeenCalled();
  });

  it('refuses a picture the document does not have', async () => {
    const out = await run([...make.slice(0, 8), 'nothing'], ENV);
    expect(out).toMatchObject({ code: 2, printed: [{ result: 'refused', code: 'no_such_picture' }] });
  });

  it('starts Chrome first and spends nothing when the checker cannot run, naming why', async () => {
    const fake = fakes({ preflight: () => Promise.resolve({ ok: false, reason: 'chrome_launch_failed' }) });
    const out = await run(make, ENV, fake);
    expect(out).toMatchObject({
      code: 2,
      printed: [{ result: 'refused', code: 'checker_unavailable', reason: 'chrome_launch_failed' }],
    });
    expect(fake.write).not.toHaveBeenCalled();
    expect(fake.close).toHaveBeenCalledTimes(1);
  });

  it('hands the checker’s settings through: the Chrome, the frame folder and the sandbox switch', async () => {
    const fake = fakes();
    await run(
      make,
      { ...ENV, KS_LIVE_PICTURE_CHROME_PATH: '/opt/chrome', KS_LIVE_PICTURE_CHROME_NO_SANDBOX: '1' },
      fake,
    );
    expect(fake.opened).toHaveBeenCalledWith({
      chromePath: '/opt/chrome',
      frameDir: '/nonexistent/web',
      noSandbox: true,
    });
  });
});

describe('content live-picture make: a run with the ports faked', () => {
  it('stores the winner with its score, notes, model and the words it gave, and prints one line of facts that holds no program', async () => {
    const fake = fakes({ total: 7 });
    const out = await run(make, ENV, fake);
    expect(out.code).toBe(0);
    expect(fake.store).toHaveBeenCalledTimes(1);
    expect(fake.store).toHaveBeenCalledWith({
      assetId: asset,
      revision: 2,
      pictureId: 'engine',
      program: PROGRAM,
      title: 'The strokes',
      controls: 'Drag the piston',
      model: 'MiniMax-M3.1-Flash',
      judgeScore: 7,
      judgeNotes:
        'strict judge (best of 3): mechanism=2 labels=1 follows=2 readable=1 plate=1 total=7 of 10, gate 6. Fix: enlarge the labels',
    });
    expect(out.printed).toHaveLength(1);
    const line = out.printed[0] as Record<string, unknown>;
    expect(line).toMatchObject({
      command: 'content live-picture make',
      result: 'stored',
      dryRun: false,
      id: 'row-1',
      asset,
      revision: 2,
      picture: 'engine',
      decision: 'store',
      gate: { total: 6, passed: true },
      scores: [7, 7, 7],
      winner: { attempt: 1, round: 0, total: 7 },
      checker: { millis: 900, fonts: 'real' },
    });
    expect((line['attempts'] as { faultsPerRound: number[] }[]).map((attempt) => attempt.faultsPerRound)).toEqual([
      [0],
      [0],
      [0],
    ]);
    expect(line['usage']).toEqual({
      writer: { model: 'MiniMax-M3.1-Flash', requests: 3, inputTokens: 24_000, outputTokens: 27_000 },
      judge: {
        model: 'claude-sonnet-5-5',
        requests: 3,
        inputTokens: 9_000,
        outputTokens: 1_200,
        usd: sonnetDollars({ requests: 3, inputTokens: 9_000, outputTokens: 1_200 }),
        pricesAsOf: '2026-11-03',
      },
    });
    // 9,000 input tokens at $2 and 1,200 output tokens at $10 a million.
    expect(sonnetDollars({ requests: 3, inputTokens: 9_000, outputTokens: 1_200 })).toBe(0.03);
    expect(JSON.stringify(out.printed)).not.toContain('kit.part');
    expect(fake.close).toHaveBeenCalledTimes(1);
  });

  it('runs best of three with two repairs unless told otherwise, and what it is told', async () => {
    const fake = fakes();
    await run([...make, '--best', '2', '--rounds', '0'], ENV, fake);
    expect(fake.write).toHaveBeenCalledTimes(2);
    expect(fake.judge).toHaveBeenCalledTimes(2);
  });

  it('with --dry-run does all of it and stores nothing', async () => {
    const fake = fakes();
    const out = await run([...make, '--dry-run'], ENV, fake);
    expect(out.code).toBe(0);
    expect(out.printed[0]).toMatchObject({ result: 'would_store', dryRun: true, decision: 'store' });
    expect(fake.write).toHaveBeenCalled();
    expect(fake.store).not.toHaveBeenCalled();
  });

  it('stores nothing under the gate, says so, and exits 2', async () => {
    const fake = fakes({ total: 5 });
    const out = await run(make, ENV, fake);
    expect(out.code).toBe(2);
    expect(out.printed[0]).toMatchObject({
      result: 'not_stored',
      decision: 'below_gate',
      gate: { total: 6, passed: false },
      why: 'the best judged total was 5 of 10, below the gate of 6: the fixed picture stays',
    });
    expect(fake.store).not.toHaveBeenCalled();
  });

  it('reports a store that refuses (the program check, the revision) as not stored', async () => {
    const fake = fakes({ stored: { kind: 'refused', reason: 'program_refused', reasons: ['uses fetch (line 1)'] } });
    const out = await run(make, ENV, fake);
    expect(out.code).toBe(2);
    expect(out.printed[0]).toMatchObject({
      result: 'not_stored',
      storeRefused: 'program_refused',
      reasons: ['uses fetch (line 1)'],
    });
  });
});

describe('the real session', () => {
  it('is wired from the world’s settings without a call to a database, a model or Chrome until the generator is used', async () => {
    const session = await openSession(readLivePictureMakeConfig(ENV), () => undefined, 'cli:test');
    const generator = session.generator();
    expect(generator.writerModel).toBe('MiniMax-M3.1-Flash');
    expect(generator.judgeModel).toBe('claude-sonnet-5-5');
    for (const port of [generator.write, generator.check, generator.judge, generator.preflight])
      expect(typeof port).toBe('function');
    await session.close();
  });

  it('refuses to build a generator for a world with no writer cap, rather than writing under a default', async () => {
    const config = readLivePictureMakeConfig({
      ...ENV,
      KS_REASONING_LIVE_PICTURE_WRITER_REQUESTS_PER_DAY: undefined,
      KS_REASONING_LIVE_PICTURE_WRITER_TOKENS_PER_DAY: undefined,
    });
    const session = await openSession(config, () => undefined, 'cli:test');
    expect(() => session.generator()).toThrow('live picture generator: not configured');
    await session.close();
  });
});
