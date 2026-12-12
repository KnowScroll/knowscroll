import { randomUUID } from 'node:crypto';
import { makeSaveObserver } from './live-picture-save.js';
import { parseArgs } from 'node:util';
import type { Kysely } from 'kysely';
import {
  ConfigurationError,
  readLivePictureMakeConfig,
  type LivePictureMakeConfig,
} from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { createDatabase, makeWithProductionScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  configuredLivePictureWriterPort,
  configuredPictureJudgePort,
  makeProductionReasoningHarness,
  postgresProductionHarnessPorts,
  productionHarnessSettings,
} from '@knowscroll/backend/reasoning/nest-providers';
import {
  boundedOptions,
  clipFaultText,
  DEFAULT_BEST,
  DEFAULT_ROUNDS,
  LIVE_PICTURE_KINDS,
  LIVE_PICTURE_LIBRARY,
  makeHarnessJudge,
  makeHarnessWriter,
  makeLivePicture,
  MAX_BEST,
  MAX_ROUNDS,
  requestBounds,
  sampleOfPicture,
  SONNET_PRICES,
  type CheckProgram,
  type JudgeProgram,
  type MakeResult,
  type Usage,
  type WriteProgram,
} from '@knowscroll/backend/modules/content';
import {
  listLivePictureCandidates,
  LiveCheckerUnavailable,
  makeLiveProgramChecker,
  putLivePicture,
  readLivePictureSource,
  type LivePictureCandidate,
  type LivePictureSource,
  type PutLivePicture,
  type PutLivePictureResult,
} from '@knowscroll/backend/modules/content/nest-providers';

type Print = (result: Record<string, unknown>) => void;

export const LIVE_PICTURE_MAKE_USAGE =
  'usage: operator.js content live-picture candidates [--limit <1-500>] | content live-picture make --asset <uuid> --revision <n> --picture <picture id> [--best <1-5>] [--rounds <0-4>] [--judge-fix <0|1>] [--dry-run] [--save-dir <dir>]';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const COMMAND = 'content live-picture';

export type Preflight =
  | { readonly ok: true; readonly millis: number; readonly fonts: 'real' | 'fallback' }
  | { readonly ok: false; readonly reason: string; readonly detail?: string };

/** What the command needs from the world: the database reads and the store, and the four ports of the generator. */
export interface MakeSession {
  listCandidates(
    limit: number | undefined,
  ): Promise<{ candidates: readonly LivePictureCandidate[]; unreadable: number }>;
  readSource(target: { assetId: string; revision: number }): Promise<LivePictureSource>;
  store(put: PutLivePicture): Promise<PutLivePictureResult>;
  /** The generator's ports. Built only for `make`: they need the harnesses and Chrome. */
  generator(): {
    readonly write: WriteProgram;
    readonly check: CheckProgram;
    readonly judge: JudgeProgram;
    /** Starts Chrome and runs the checker's own small program, before any model is asked; `ok: false` says why the checker cannot run. */
    readonly preflight: (signal: AbortSignal) => Promise<Preflight>;
    readonly writerModel: string;
    readonly judgeModel: string;
  };
  close(): Promise<void>;
}

export type OpenSession = (config: LivePictureMakeConfig, logEvent: LogEvent, source: string) => Promise<MakeSession>;

export interface MakeCommandOptions {
  /** `cli:<name>`: who ran the command, recorded by the harness as who dispatched the attempts. */
  readonly source: string;
  readonly env?: NodeJS.ProcessEnv;
  /** A line for the terminal as the work goes; stderr unless given (the result is the one JSON line on stdout). */
  readonly progress?: (line: string) => void;
  /** Tests give a session with fake ports; the default opens the database, the harnesses and Chrome. */
  readonly open?: OpenSession;
}

/** The real session: the world's database, the MiniMax writer's harness, the picture judge's harness (built per judgement) and Chrome. */
export const openSession: OpenSession = (config, logEvent, source) => {
  const database = createDatabase<Database>(config.database, {
    onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
  });
  const db: Kysely<Database> = database.db;
  const withScope = makeWithProductionScope(db, {
    enabled: config.reasoning.productionEnabled,
    lockTimeoutMs: config.scopeLockTimeoutMs,
  });
  const authority = { scopeId: 'scroll-supply', generation: config.productionGeneration } as const;
  const harnessOver = (model: NonNullable<ReturnType<typeof configuredLivePictureWriterPort>>) =>
    makeProductionReasoningHarness(
      postgresProductionHarnessPorts({
        db,
        withProductionScope: withScope,
        enabled: config.reasoning.productionEnabled,
        model,
        logEvent,
        settings: productionHarnessSettings(config.reasoning, source),
      }),
    );
  return Promise.resolve({
    listCandidates: (limit) => listLivePictureCandidates(db, { limit }),
    readSource: (target) => readLivePictureSource(db, target),
    store: (put) => putLivePicture(db, put),
    generator() {
      // Streamed (D-485): MiniMax answers take up to 810 s, past the 300 s a plain request may wait. No other role gets this port.
      const writerPort = configuredLivePictureWriterPort(config.reasoning);
      const writerCap = config.reasoning.livePictureWriterCap;
      const judgeCap = config.reasoning.anthropic?.judgeCap;
      if (writerPort === undefined || writerCap === undefined || judgeCap === undefined)
        throw new Error('live picture generator: not configured');
      const checker = makeLiveProgramChecker({
        chromePath: config.livePictures.chromePath,
        frameDir: config.livePictures.frameDir,
        fontDir: config.livePictures.fontDir,
        noSandbox: config.livePictures.noSandbox,
      });
      return {
        write: makeHarnessWriter({
          harness: harnessOver(writerPort),
          withScope,
          authority,
          budget: writerCap,
          newRunId: randomUUID,
        }),
        check: checker.check,
        judge: makeHarnessJudge({
          harnessFor: (pictures) => {
            const port = configuredPictureJudgePort(config.reasoning, pictures);
            if (port === undefined) throw new Error('live picture generator: no picture judge');
            return harnessOver(port);
          },
          withScope,
          authority,
          budget: judgeCap,
          newRunId: randomUUID,
        }),
        preflight: async (signal) => {
          try {
            return { ok: true, ...(await checker.preflight(signal)) };
          } catch (error) {
            if (error instanceof LiveCheckerUnavailable)
              return { ok: false, reason: error.code, ...(error.detail ? { detail: error.detail } : {}) };
            throw error;
          }
        },
        writerModel: writerPort.model,
        judgeModel: config.reasoning.anthropic?.model ?? 'none',
      };
    },
    close: () => database.close(),
  } satisfies MakeSession);
};

const revisionOf = (value: string | undefined): number | undefined => {
  const revision = value === undefined ? Number.NaN : Number(value);
  return Number.isInteger(revision) && revision >= 1 && revision <= 1_000_000 ? revision : undefined;
};

const whole = (value: string | undefined, min: number, max: number, fallback: number): number | undefined => {
  if (value === undefined) return fallback;
  const number = Number(value);
  return Number.isInteger(number) && number >= min && number <= max ? number : undefined;
};

/** Sonnet's dollars for the judge's tokens, at the table in code (`SONNET_PRICES`, dated): the judge is the only paid Sonnet use of this command. */
export const sonnetDollars = (usage: Usage): number =>
  Math.round(
    ((usage.inputTokens * SONNET_PRICES.inputUsdPerMTok + usage.outputTokens * SONNET_PRICES.outputUsdPerMTok) /
      1_000_000) *
      10_000,
  ) / 10_000;

/** The judge's scores and fixes as the words kept with a stored picture (at most 4,000 characters). */
function notesOf(result: MakeResult): string {
  const winner = result.winner;
  if (winner === undefined) return '';
  const scores = Object.entries(winner.verdict.scores)
    .map(([key, value]) => `${key}=${String(value)}`)
    .join(' ');
  const fixed =
    winner.source === 'judge-fix' ? ', after one judge-fix round that scored higher than the first program' : '';
  return `strict judge (best of ${String(result.attempts.length)}${fixed}): ${scores} total=${String(winner.verdict.total)} of 10, gate ${String(result.gate)}. ${winner.verdict.fixes.map((fix) => `Fix: ${fix}`).join(' ')}`.slice(
    0,
    4_000,
  );
}

/** One JSON line of what happened: attempts, faults per round, scores, the gate and the spend. */
function reportOf(
  result: MakeResult,
  facts: {
    asset: string;
    revision: number;
    picture: string;
    writerModel: string;
    judgeModel: string;
    preflight: { millis: number; fonts: string };
  },
): Record<string, unknown> {
  return {
    asset: facts.asset,
    revision: facts.revision,
    picture: facts.picture,
    decision: result.decision,
    why: result.why,
    gate: { total: result.gate, passed: result.decision === 'store' },
    examples: result.exampleKeys,
    attempts: result.attempts.map((attempt) => ({
      attempt: attempt.attempt + 1,
      // The faults left in each round, in order (0 ends an attempt), and what the checker found by kind.
      faultsPerRound: attempt.rounds.map((round) => round.faults),
      rounds: attempt.rounds.map((round) => ({
        result: round.result,
        faults: round.faults,
        kinds: round.kinds,
        // The same faults with the place and the colour scheme left out: one text too small is 90 faults in a picture of 12 states and 1 here.
        distinct: round.distinct,
        distinctKinds: round.distinctKinds,
        lines: round.lines,
      })),
      clean: attempt.clean,
      ...(attempt.bestRound === undefined ? {} : { bestRound: attempt.bestRound }),
      ...(attempt.judged === undefined ? {} : { score: attempt.judged.total, scores: attempt.judged.scores }),
      ...(attempt.notJudged === undefined ? {} : { notJudged: attempt.notJudged }),
    })),
    scores: result.attempts.flatMap((attempt) => (attempt.judged === undefined ? [] : [attempt.judged.total])),
    // The judge-fix round (Q44 A): asked, or why not; the faults left in each of its requests (the fix request, then its repairs); the new
    // program's scores when it was judged; which program the run went on with; and what the round alone spent (it is in `usage` too).
    judgeFix: {
      requested: result.judgeFix.requested,
      why: result.judgeFix.why,
      ...(result.judgeFix.earlier === undefined
        ? {}
        : {
            fixed: { attempt: result.judgeFix.earlier.attempt + 1, total: result.judgeFix.earlier.total },
            fixes: result.judgeFix.fixes,
          }),
      faultsPerRound: result.judgeFix.rounds.map((round) => round.faults),
      rounds: result.judgeFix.rounds.map((round) => ({
        result: round.result,
        faults: round.faults,
        kinds: round.kinds,
        distinct: round.distinct,
        distinctKinds: round.distinctKinds,
        lines: round.lines,
      })),
      clean: result.judgeFix.clean,
      ...(result.judgeFix.judged === undefined
        ? {}
        : { score: result.judgeFix.judged.total, scores: result.judgeFix.judged.scores }),
      ...(result.judgeFix.kept === undefined ? {} : { kept: result.judgeFix.kept }),
      usage: { writer: result.judgeFix.writer, judge: result.judgeFix.judge },
    },
    winner:
      result.winner === undefined
        ? null
        : {
            attempt: result.winner.attempt + 1,
            source: result.winner.source,
            round: result.winner.round,
            total: result.winner.verdict.total,
          },
    // The totals include the judge-fix round's requests (`judgeFix.usage` is its share).
    usage: {
      writer: { model: facts.writerModel, ...result.writer },
      judge: {
        model: facts.judgeModel,
        ...result.judge,
        usd: sonnetDollars(result.judge),
        pricesAsOf: SONNET_PRICES.asOf,
      },
    },
    checker: facts.preflight,
    ...(result.stoppedBy === undefined ? {} : { stoppedBy: result.stoppedBy }),
  };
}

const toStderr = (line: string): void => {
  process.stderr.write(`live-picture: ${line}\n`);
};

/**
 * `content live-picture candidates [--limit n]`: the pictures of served document v3 Scrolls that may get a live program: of each Scroll whose shape
 * is `mechanism`, the picture the most beats show, of kind flow, cycle or grid. Asset, revision, picture id, titles, kind, beats and whether a program
 * is stored. Reads only.
 *
 * `content live-picture make --asset <uuid> --revision <n> --picture <picture id> [--best 3] [--rounds 2] [--dry-run] [--save-dir <dir>]` (#895, D-480): MiniMax writes
 * the program (best of three attempts, each repaired up to twice from the checker's exact fault lines, with the two nearest library programs as
 * examples), the checker runs it in a network-blocked Chrome inside the shipped frame under hard time limits (2 s to build, 250 ms a state), the
 * strict Sonnet judge scores every clean attempt from screenshots, and the best is stored at a total of 6 of 10 or more, else nothing is stored and
 * the fixed picture stays. `--dry-run` does everything and stores nothing (it spends the same). Prints one JSON line: attempts, faults per round,
 * scores, the gate, tokens and requests per role and Sonnet's dollars. `--save-dir` also writes, as the run goes, each attempt's program per round,
 * its first 50 fault lines, its screenshots, and the judge's pictures and verdicts (`live-picture-save.ts`); the result line is kept there too.
 *
 * Refused outside dev, ci and local and where `KS_LIVE_PICTURES_ENABLED` is not 1, without the writer's own cap
 * (`KS_REASONING_LIVE_PICTURE_WRITER_*`), without the MiniMax and Anthropic providers, and for a revision that is not the one the asset serves.
 * Exit status: 0 stored (or, with `--dry-run`, would be stored), 2 refused or nothing stored, 1 failure. Output is codes and counts: never a program.
 */
export async function livePictureMakeCommand(
  argv: readonly string[],
  print: Print,
  logEvent: LogEvent,
  options: MakeCommandOptions,
): Promise<number> {
  const usage = (): number => {
    print({ result: 'usage', usage: LIVE_PICTURE_MAKE_USAGE });
    return 2;
  };
  let args;
  try {
    args = parseArgs({
      args: [...argv],
      options: {
        asset: { type: 'string' },
        revision: { type: 'string' },
        picture: { type: 'string' },
        limit: { type: 'string' },
        best: { type: 'string' },
        rounds: { type: 'string' },
        'judge-fix': { type: 'string' },
        'dry-run': { type: 'boolean', default: false },
        'save-dir': { type: 'string' },
      },
      allowPositionals: true,
      strict: true,
    });
  } catch {
    return usage();
  }
  const [area, command, sub] = args.positionals;
  const { asset, revision, picture, limit, best, rounds } = args.values;
  const judgeFixFlag = args.values['judge-fix'];
  const saveDir = args.values['save-dir'];
  const dryRun = args.values['dry-run'] === true;
  if (area !== 'content' || command !== 'live-picture' || args.positionals.length !== 3) return usage();
  const env = options.env ?? process.env;
  const open = options.open ?? openSession;

  if (sub === 'candidates') {
    if (
      asset !== undefined ||
      revision !== undefined ||
      picture !== undefined ||
      best !== undefined ||
      rounds !== undefined ||
      judgeFixFlag !== undefined ||
      saveDir !== undefined ||
      dryRun
    )
      return usage();
    const max = whole(limit, 1, 500, 0);
    if (max === undefined) return usage();
    return withSession(env, open, logEvent, options.source, print, async (session) => {
      const found = await session.listCandidates(limit === undefined ? undefined : max);
      print({
        command: `${COMMAND} candidates`,
        count: found.candidates.length,
        unreadable: found.unreadable,
        candidates: found.candidates,
      });
      return 0;
    });
  }

  if (sub !== 'make' || limit !== undefined) return usage();
  const bestOf = whole(best, 1, MAX_BEST, DEFAULT_BEST);
  const repairs = whole(rounds, 0, MAX_ROUNDS, DEFAULT_ROUNDS);
  // One extra round with the judge's fixes (Q44 A), on unless `--judge-fix 0`.
  const judgeFixOn = whole(judgeFixFlag, 0, 1, 1);
  const revisionNumber = revisionOf(revision);
  const pictureId = picture?.trim();
  if (
    asset === undefined ||
    !UUID.test(asset) ||
    revisionNumber === undefined ||
    pictureId === undefined ||
    pictureId === '' ||
    bestOf === undefined ||
    repairs === undefined ||
    judgeFixOn === undefined ||
    (saveDir !== undefined && saveDir.trim() === '')
  )
    return usage();
  const assetId = asset.toLowerCase();
  const refuse = (code: string, extra: Record<string, unknown> = {}): number => {
    print({ command: `${COMMAND} make`, result: 'refused', code, ...extra });
    return 2;
  };

  return withSession(env, open, logEvent, options.source, print, async (session, config) => {
    const reasoning = config.reasoning;
    // What the command spends, and where: refused before anything is read or sent.
    if (!reasoning.productionEnabled) return refuse('production_disabled');
    if (reasoning.minimax === undefined)
      return refuse('writer_unavailable', { needs: 'KS_REASONING_PROVIDER=minimax and MINIMAX_API_KEY' });
    if (reasoning.anthropic === undefined)
      return refuse('judge_unavailable', { needs: 'KS_SCROLL_WRITER_ANTHROPIC_ENABLED=1 and ANTHROPIC_API_KEY' });
    if (reasoning.livePictureWriterCap === undefined)
      return refuse('live_picture_writer_off', {
        needs: 'KS_REASONING_LIVE_PICTURE_WRITER_REQUESTS_PER_DAY and KS_REASONING_LIVE_PICTURE_WRITER_TOKENS_PER_DAY',
      });

    const source = await session.readSource({ assetId, revision: revisionNumber });
    if (source.kind === 'refused') return refuse(source.reason);
    if (source.document.shape !== 'mechanism') return refuse('not_a_mechanism');
    const kind = source.document.pictures.find((candidate) => candidate.id === pictureId)?.kind;
    if (kind === undefined) return refuse('no_such_picture');
    if (!(LIVE_PICTURE_KINDS as readonly string[]).includes(kind)) return refuse('picture_kind_not_live', { kind });
    const sample = sampleOfPicture(source.document, pictureId);
    if (sample === undefined) return refuse('picture_not_shown');

    const abort = new AbortController();
    const stop = (): void => abort.abort();
    process.once('SIGTERM', stop);
    process.once('SIGINT', stop);
    try {
      const bounds = requestBounds({ best: bestOf, rounds: repairs, judgeFix: judgeFixOn === 1 });
      const saver = saveDir === undefined ? undefined : makeSaveObserver(saveDir);
      const generator = session.generator();
      // Chrome is started and the frame loaded before a model is asked anything: a checker that cannot run is found for nothing.
      const preflight = await generator.preflight(abort.signal);
      if (!preflight.ok)
        return refuse('checker_unavailable', {
          reason: preflight.reason,
          ...(preflight.detail === undefined ? {} : { detail: preflight.detail }),
        });
      (options.progress ?? toStderr)(
        `checker ready (${String(preflight.millis)} ms, ${preflight.fonts} fonts); best of ${String(bestOf)}, ${String(repairs)} repairs, judge-fix ${judgeFixOn === 1 ? 'on' : 'off'}; at most ${String(bounds.writer)} writer requests (${String(bounds.writerWithResends)} with resends) and ${String(bounds.judge)} judge requests`,
      );
      const result = await makeLivePicture(
        {
          write: generator.write,
          check: generator.check,
          judge: generator.judge,
          library: LIVE_PICTURE_LIBRARY,
          progress: options.progress ?? toStderr,
          observe: saver,
        },
        sample,
        boundedOptions({ best: bestOf, rounds: repairs, judgeFix: judgeFixOn === 1 }),
        abort.signal,
      );
      const facts = {
        asset: assetId,
        revision: revisionNumber,
        picture: pictureId,
        writerModel: generator.writerModel,
        judgeModel: generator.judgeModel,
        preflight: { millis: preflight.millis, fonts: preflight.fonts },
      };
      const report = { ...reportOf(result, facts), ...(saver === undefined ? {} : { savedTo: saver.dir }) };
      // The line the command prints is also kept with what was saved; a folder that cannot be written never changes the result.
      const emit = async (line: Record<string, unknown>): Promise<void> => {
        print(line);
        await saver?.result(line).catch(() => (options.progress ?? toStderr)('could not save result.json'));
      };
      if (result.decision !== 'store' || result.winner === undefined) {
        await emit({ command: `${COMMAND} make`, result: 'not_stored', dryRun, ...report });
        return 2;
      }
      if (dryRun) {
        await emit({ command: `${COMMAND} make`, result: 'would_store', dryRun, ...report });
        return 0;
      }
      const stored = await session.store({
        assetId,
        revision: revisionNumber,
        pictureId,
        program: result.winner.answer.code,
        title: result.winner.answer.title === undefined ? undefined : clipFaultText(result.winner.answer.title, 160),
        controls:
          result.winner.answer.controls === undefined ? undefined : clipFaultText(result.winner.answer.controls, 160),
        model: generator.writerModel,
        judgeScore: result.winner.verdict.total,
        judgeNotes: notesOf(result),
      });
      if (stored.kind === 'refused') {
        await emit({
          command: `${COMMAND} make`,
          result: 'not_stored',
          dryRun,
          storeRefused: stored.reason,
          ...(stored.reasons === undefined ? {} : { reasons: stored.reasons }),
          ...report,
        });
        return 2;
      }
      await emit({
        command: `${COMMAND} make`,
        result: 'stored',
        dryRun,
        id: stored.id,
        ...(stored.replaced === undefined ? {} : { retired: stored.replaced }),
        ...report,
      });
      return 0;
    } finally {
      process.off('SIGTERM', stop);
      process.off('SIGINT', stop);
    }
  });
}

/** Reads the configuration, opens a session, runs `work` and closes the session whatever happens. */
async function withSession(
  env: NodeJS.ProcessEnv,
  open: OpenSession,
  logEvent: LogEvent,
  source: string,
  print: Print,
  work: (session: MakeSession, config: LivePictureMakeConfig) => Promise<number>,
): Promise<number> {
  let config: LivePictureMakeConfig;
  try {
    config = readLivePictureMakeConfig(env);
  } catch (error) {
    if (!(error instanceof ConfigurationError)) throw error;
    // The problems are names of settings and one word each, never a value.
    print({ command: `${COMMAND}`, result: 'refused', code: 'configuration', problems: error.problems });
    return 2;
  }
  let session: MakeSession | undefined;
  try {
    session = await open(config, logEvent, source);
    return await work(session, config);
  } catch (error) {
    logEvent('process.crashed', { reasonCode: 'live_picture_make_failed', error });
    return 1;
  } finally {
    await session?.close();
  }
}
