import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi, type Mock } from 'vitest';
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
      ['content', 'live-picture', 'candidates', '--save-dir', '/tmp/x'],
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
      [...make, '--judge-fix', '2'],
      [...make, '--judge-fix', 'yes'],
      [...make, '--judge-fix'],
      ['content', 'live-picture', 'candidates', '--judge-fix', '0'],
      [...make, '--limit', '3'],
      [...make, '--save-dir'],
      [...make, '--save-dir', ' '],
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
    // The judge-fix round was tried (the fake gives the same program and the same total back): the earlier one is kept.
    expect(out.printed[0]).toMatchObject({
      result: 'not_stored',
      decision: 'below_gate',
      gate: { total: 6, passed: false },
      why: 'the best judged total was 5 of 10, below the gate of 6 (a judge-fix round was tried: its program did not score higher, so the earlier one was kept): the fixed picture stays',
    });
    expect(fake.store).not.toHaveBeenCalled();
  });

  it('with --judge-fix 0 does not ask for the extra round, and the line says why', async () => {
    const fake = fakes({ total: 5 });
    const out = await run([...make, '--judge-fix', '0'], ENV, fake);
    expect(out.code).toBe(2);
    expect(fake.write).toHaveBeenCalledTimes(3);
    expect(fake.judge).toHaveBeenCalledTimes(3);
    expect(out.printed[0]).toMatchObject({
      decision: 'below_gate',
      why: 'the best judged total was 5 of 10, below the gate of 6: the fixed picture stays',
      judgeFix: { requested: false, why: 'off', faultsPerRound: [] },
    });
  });

  it('asks for the extra round by default, stores a clean program that scores higher, and prints the round: scores, the program that won, the requests and tokens it added', async () => {
    const fake = fakes();
    // The three attempts score 5; the judge-fix program (the fourth judgement) scores 8.
    const judgment = (total: number, scores: Record<string, number>) =>
      Promise.resolve({
        kind: 'judged' as const,
        verdict: { scores, total, fixes: ['enlarge the labels'] },
        usage: { requests: 1, inputTokens: 3_000, outputTokens: 400 },
      });
    const five = { mechanism: 1, labels: 1, follows: 1, readable: 1, plate: 1 };
    fake.judge
      .mockReturnValueOnce(judgment(5, five))
      .mockReturnValueOnce(judgment(5, five))
      .mockReturnValueOnce(judgment(5, five))
      .mockReturnValueOnce(judgment(8, { mechanism: 2, labels: 2, follows: 2, readable: 1, plate: 1 }));
    const out = await run(make, ENV, fake);
    expect(out.code).toBe(0);
    expect(fake.write).toHaveBeenCalledTimes(4);
    expect(fake.judge).toHaveBeenCalledTimes(4);
    expect(fake.store).toHaveBeenCalledWith(
      expect.objectContaining({
        judgeScore: 8,
        judgeNotes:
          'strict judge (best of 3, after one judge-fix round that scored higher than the first program): mechanism=2 labels=2 follows=2 readable=1 plate=1 total=8 of 10, gate 6. Fix: enlarge the labels',
      }),
    );
    const line = out.printed[0] as Record<string, unknown>;
    expect(line).toMatchObject({
      result: 'stored',
      decision: 'store',
      scores: [5, 5, 5],
      winner: { attempt: 1, source: 'judge-fix', total: 8 },
      judgeFix: {
        requested: true,
        why: 'better',
        fixed: { attempt: 1, total: 5 },
        fixes: 1,
        faultsPerRound: [0],
        clean: true,
        score: 8,
        scores: { mechanism: 2, labels: 2, follows: 2, readable: 1, plate: 1 },
        kept: 'judge-fix',
        usage: {
          writer: { requests: 1, inputTokens: 8_000, outputTokens: 9_000 },
          judge: { requests: 1, inputTokens: 3_000, outputTokens: 400 },
        },
      },
    });
    // The totals include the round: 3 attempts and the round.
    expect(line['usage']).toMatchObject({
      writer: { requests: 4, inputTokens: 32_000, outputTokens: 36_000 },
      judge: { requests: 4, inputTokens: 12_000, outputTokens: 1_600 },
    });
    // The fake's writer was asked once with the judge's fixes.
    const asked = fake.write.mock.calls as unknown as [{ judgeFix?: { fixes: string[]; total: number } }][];
    expect(asked.filter(([request]) => request.judgeFix !== undefined)).toHaveLength(1);
    expect(asked.find(([request]) => request.judgeFix !== undefined)?.[0].judgeFix).toMatchObject({
      fixes: ['enlarge the labels'],
      total: 5,
    });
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

describe('content live-picture make --save-dir: what was written can be looked at', () => {
  const folders: string[] = [];
  afterAll(async () => {
    for (const folder of folders) await rm(folder, { recursive: true, force: true });
  });
  const fresh = async (): Promise<string> => {
    const folder = await mkdtemp(join(tmpdir(), 'ks-live-save-'));
    folders.push(folder);
    return folder;
  };

  it('saves each round’s program, answer, first 50 fault lines and screenshots, and the judge’s pictures and verdict, and keeps the printed line', async () => {
    const dir = await fresh();
    const fake = fakes({ total: 7 });
    // Round 0 of the one attempt has 60 faults (one text at 60 places); round 1 is clean.
    const faulty = Array.from({ length: 60 }, (_, index) => ({
      kind: 'small' as const,
      text: 'small: "Label" is size 12, the least is 13',
      scheme: 'light' as const,
      place: { state: index % 3, offset: Math.floor(index / 3) / 20 },
    }));
    fake.check.mockReturnValueOnce(
      Promise.resolve({ faults: faulty, shots: [], fonts: 'real', millis: 5, schemes: ['light', 'dark'] }),
    );
    const out = await run([...make, '--best', '1', '--rounds', '1', '--save-dir', dir], ENV, fake);
    expect(out.code).toBe(0);
    expect(out.printed[0]).toMatchObject({ result: 'stored', savedTo: dir });

    const round0 = join(dir, 'attempt-1', 'round-0');
    expect(await readFile(join(round0, 'program.js'), 'utf8')).toBe(`${PROGRAM}\n`);
    expect(JSON.parse(await readFile(join(round0, 'answer.json'), 'utf8'))).toEqual({
      title: 'The strokes',
      controls: 'Drag the piston',
    });
    const faults = (await readFile(join(round0, 'faults.txt'), 'utf8')).trimEnd().split('\n');
    expect(faults[0]).toBe('60 faults, 1 distinct (a text seen in light and dark and at every quarter step is one)');
    expect(faults).toHaveLength(1 + 50 + 1);
    expect(faults[1]).toBe('light paragraph 1: small: "Label" is size 12, the least is 13');
    expect(faults.at(-1)).toBe('... and 10 more');
    // The shots of the clean round are there for every whole state, the faulty round had none.
    expect(await readdir(round0)).not.toContain('state-01.jpg');
    expect((await readdir(join(dir, 'attempt-1', 'round-1'))).filter((name) => name.endsWith('.jpg'))).toEqual([
      'state-01.jpg',
      'state-02.jpg',
      'state-03.jpg',
    ]);
    // What the judge saw and said.
    expect(JSON.parse(await readFile(join(dir, 'attempt-1', 'judge', 'verdict.json'), 'utf8'))).toMatchObject({
      judged: true,
      total: 7,
      fixes: ['enlarge the labels'],
    });
    expect((await readdir(join(dir, 'attempt-1', 'judge'))).sort()).toEqual([
      'paragraph-01.jpg',
      'paragraph-02.jpg',
      'paragraph-03.jpg',
      'verdict.json',
    ]);
    expect(JSON.parse(await readFile(join(dir, 'result.json'), 'utf8'))).toMatchObject({ result: 'stored' });
  });

  it('keeps what a stopped run had, and a folder that cannot be written never changes the result', async () => {
    const dir = await fresh();
    const fake = fakes();
    fake.judge.mockReturnValueOnce(
      Promise.resolve({
        kind: 'not_judged',
        code: 'budget_exhausted_role_tokens',
        usage: { requests: 0, inputTokens: 0, outputTokens: 0 },
        stop: true,
      }),
    );
    const stopped = await run([...make, '--best', '1', '--rounds', '0', '--save-dir', dir], ENV, fake);
    expect(stopped.code).toBe(2);
    expect(stopped.printed[0]).toMatchObject({ result: 'not_stored', savedTo: dir });
    expect(JSON.parse(await readFile(join(dir, 'attempt-1', 'judge', 'verdict.json'), 'utf8'))).toMatchObject({
      judged: false,
      code: 'budget_exhausted_role_tokens',
      stopsTheRun: true,
    });
    expect(JSON.parse(await readFile(join(dir, 'result.json'), 'utf8'))).toMatchObject({ result: 'not_stored' });

    // A path under a file cannot be made: the run still goes to its end and prints what it would have.
    const blocked = join(dir, 'result.json', 'inside');
    const unsaved = await run([...make, '--best', '1', '--rounds', '0', '--save-dir', blocked], ENV, fakes());
    expect(unsaved.code).toBe(0);
    expect(unsaved.printed[0]).toMatchObject({ result: 'stored' });
  });

  it('saves the judge-fix round beside the attempts, in judge-fix/, with its own judgement', async () => {
    const dir = await fresh();
    const fake = fakes();
    const judgment = (total: number) =>
      Promise.resolve({
        kind: 'judged' as const,
        verdict: {
          scores: { mechanism: 1, labels: 1, follows: 1, readable: 1, plate: 1 },
          total,
          fixes: ['enlarge the labels'],
        },
        usage: { requests: 1, inputTokens: 3_000, outputTokens: 400 },
      });
    fake.judge.mockReturnValueOnce(judgment(5)).mockReturnValueOnce(judgment(4));
    const out = await run([...make, '--best', '1', '--rounds', '1', '--save-dir', dir], ENV, fake);
    expect(out.code).toBe(2);
    expect(out.printed[0]).toMatchObject({ judgeFix: { requested: true, why: 'not_better', kept: 'earlier' } });
    expect(await readdir(dir)).toEqual(expect.arrayContaining(['attempt-1', 'judge-fix', 'result.json']));
    expect(await readFile(join(dir, 'judge-fix', 'round-0', 'program.js'), 'utf8')).toBe(`${PROGRAM}\n`);
    expect((await readdir(join(dir, 'judge-fix', 'round-0'))).filter((name) => name.endsWith('.jpg'))).toHaveLength(3);
    expect(JSON.parse(await readFile(join(dir, 'judge-fix', 'judge', 'verdict.json'), 'utf8'))).toMatchObject({
      judged: true,
      total: 4,
    });
    // The attempt's own judgement is still where it was.
    expect(JSON.parse(await readFile(join(dir, 'attempt-1', 'judge', 'verdict.json'), 'utf8'))).toMatchObject({
      total: 5,
    });
  });

  it('writes nothing when no folder is asked for', async () => {
    const out = await run([...make, '--best', '1', '--rounds', '0'], ENV);
    expect(out.printed[0]).not.toHaveProperty('savedTo');
  });
});
