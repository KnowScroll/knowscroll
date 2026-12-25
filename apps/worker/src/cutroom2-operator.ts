import { parseArgs } from 'node:util';
import {
  ConfigurationError,
  readCutroomV2Config,
  type CutroomV2Config,
} from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { createDatabase, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { composeCutroomV2Operator } from '@knowscroll/backend/modules/content/nest-providers';

type Print = (result: Record<string, unknown>) => void;

const usage =
  'usage: operator.js cutroom2 order --recipe <key> [--research] [--template <name>] | cutroom2 resend --attempt <uuid> | cutroom2 follow (--recipe <key> | --attempt <uuid>) [--wait-seconds <n>] | cutroom2 import --attempt <uuid> | cutroom2 publish --attempt <uuid> | cutroom2 status | cutroom2 write-off --attempt <uuid> --reason <text> | cutroom2 adopt-test --job <id> [--recipe <key>] (ci and local only)';

const POLL_SECONDS = 20;
const MAX_WAIT_SECONDS = 3600;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const RECIPE_KEY = /^[a-z0-9][a-z0-9._-]{0,79}$/u;
const TEMPLATE = /^[A-Za-z0-9._-]{1,80}$/u;
const JOB_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u;

const sleep = (seconds: number) => new Promise<void>((resolve) => setTimeout(resolve, seconds * 1000));

/** Who ran the command, for a write-off's reason: the user behind `sudo`, else the login user. */
function operatorName(env: NodeJS.ProcessEnv): string {
  const candidate = env['SUDO_USER'] ?? env['USER'] ?? env['LOGNAME'] ?? 'unknown';
  return /^[a-z_][a-z0-9_.-]{0,31}$/.test(candidate) ? candidate : 'unknown';
}

/** Exit 0 when the command did what was asked or the work is under way; 2 when it refused or must wait. */
const exitCodeOf = (result: { readonly kind: string }): number =>
  ['refused', 'held', 'unknown', 'idle', 'closed'].includes(result.kind) ? 2 : 0;

type Operator = ReturnType<typeof composeCutroomV2Operator>;

async function run(
  command: string,
  values: Record<string, string | boolean | undefined>,
  operator: Operator,
  print: Print,
) {
  const text = (name: string) => (typeof values[name] === 'string' ? values[name] : undefined);
  const attempt = text('attempt');
  const validAttempt = attempt !== undefined && UUID.test(attempt) ? attempt : undefined;
  switch (command) {
    case 'order': {
      const recipe = text('recipe');
      const template = text('template');
      if (recipe === undefined || !RECIPE_KEY.test(recipe)) return undefined;
      if (template !== undefined && !TEMPLATE.test(template)) return undefined;
      return operator.order({
        recipeKey: recipe,
        research: values['research'] === true,
        ...(template === undefined ? {} : { template }),
      });
    }
    case 'resend':
      return validAttempt === undefined ? undefined : operator.resend({ attemptId: validAttempt });
    case 'follow': {
      const recipe = text('recipe');
      if ((validAttempt === undefined) === (recipe === undefined)) return undefined;
      const requested = Number(values['wait-seconds'] ?? 0);
      const waitSeconds = Number.isFinite(requested) && requested > 0 ? Math.min(requested, MAX_WAIT_SECONDS) : 0;
      const deadline = Date.now() + waitSeconds * 1000;
      for (;;) {
        const result = await operator.follow(
          validAttempt === undefined ? { recipeKey: recipe! } : { attemptId: validAttempt },
        );
        const waiting = result.kind === 'running' || (result.kind === 'unknown' && waitSeconds > 0);
        if (!waiting || Date.now() + POLL_SECONDS * 1000 > deadline) return result;
        print({ command: 'cutroom2 follow', ...result });
        await sleep(POLL_SECONDS);
      }
    }
    case 'import':
      return validAttempt === undefined ? undefined : operator.import({ attemptId: validAttempt });
    case 'publish':
      return validAttempt === undefined ? undefined : operator.publish({ attemptId: validAttempt });
    case 'status':
      return operator.status();
    case 'write-off': {
      const reason = text('reason');
      if (validAttempt === undefined || reason === undefined || reason.trim() === '') return undefined;
      return operator.writeOff({
        attemptId: validAttempt,
        reason: `cli:${operatorName(process.env)}: ${reason.trim()}`,
      });
    }
    case 'adopt-test': {
      const job = text('job');
      const recipe = text('recipe');
      if (job === undefined || !JOB_ID.test(job)) return undefined;
      return operator.adoptTest(recipe === undefined ? { jobId: job } : { jobId: job, recipeKey: recipe });
    }
    default:
      return undefined;
  }
}

/**
 * `node dist/operator.js cutroom2 <command> [options]`: the commands that order a Reel from cutroom-v2 and bring its cut into a world (#911,
 * #912, #906). Results are one JSON line on stdout, never request bytes, result text or credentials. Exit 0 done or under way, 2 refused
 * or not ready yet, 1 failure. `order` and `resend` are the only commands that send anything (one POST, D-473) and so the only ones
 * that spend; `order` is for the worlds dev, stage, ci and local.
 */
export async function cutroom2Command(argv: readonly string[], print: Print, logEvent: LogEvent): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      options: {
        recipe: { type: 'string' },
        research: { type: 'boolean' },
        template: { type: 'string' },
        attempt: { type: 'string' },
        job: { type: 'string' },
        reason: { type: 'string' },
        'wait-seconds': { type: 'string' },
      },
      allowPositionals: true,
      strict: true,
    });
  } catch {
    print({ result: 'usage', usage });
    return 2;
  }
  let config: CutroomV2Config;
  try {
    config = readCutroomV2Config(process.env);
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.start_failed', { reasonCode: 'config_failed', error });
    return 1;
  }
  const world = createDatabase<Database>(config.database, {
    onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
  });
  const [command] = parsed.positionals;
  try {
    const operator = composeCutroomV2Operator(world.db, {
      world: config.world,
      origin: config.origin,
      token: config.token,
      mediaRoot: config.mediaRoot,
      ffprobePath: config.ffprobePath,
      publishUnapproved: config.publishUnapproved,
      logEvent,
    });
    const result =
      parsed.positionals.length === 1 ? await run(command ?? '', parsed.values, operator, print) : undefined;
    if (result === undefined) {
      print({ result: 'usage', usage });
      return 2;
    }
    print({ command: `cutroom2 ${command}`, ...result });
    return 'kind' in result ? exitCodeOf(result) : 0;
  } catch (error) {
    logEvent('process.crashed', { reasonCode: 'cutroom2_command_failed', error });
    print({ command: `cutroom2 ${command}`, result: 'failed' });
    return 1;
  } finally {
    await world.close();
  }
}
