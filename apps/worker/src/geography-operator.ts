import { parseArgs } from 'node:util';
import {
  ConfigurationError,
  readContentOperatorConfig,
  readWorkerOperatorConfig,
} from '@knowscroll/backend/infrastructure/config';
import { createBoss } from '@knowscroll/backend/infrastructure/jobs';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { createDatabase, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { markNamesDue, sendBackfillGroups } from '@knowscroll/backend/modules/geography/nest-providers';
import { reconcileCoverageDirty } from '@knowscroll/backend/modules/personal-context/nest-providers';

type Print = (result: Record<string, unknown>) => void;

export const RECONCILE_USAGE =
  'usage: operator.js geography reconcile-coverage [--universe <uuid>] [--unit <explanationUnitId>]... [--dry-run]';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * `geography reconcile-coverage [--universe <uuid>] [--unit <id>]... [--dry-run]` (#674, D-416): the one-time pass for readers
 * who read before dirty tracking existed. With `--unit` only the topics holding a key of those explanation units are marked,
 * and a row waiting out a backoff is made eligible at once: what Content trusts changed for them. It marks every topic that has a support key dirty, for one universe or for all, so the
 * Cartographer's next runs read each topic once, newest first, in paced batches. It reads no support, calls no model and
 * starts no run; running it twice marks nothing new. It prints one JSON line of counts only. Exit 0 done, 2 bad usage,
 * 1 failure.
 */
export async function reconcileCoverageCommand(
  argv: readonly string[],
  print: Print,
  logEvent: LogEvent,
): Promise<number> {
  let args;
  try {
    args = parseArgs({
      args: [...argv],
      options: {
        universe: { type: 'string' },
        unit: { type: 'string', multiple: true },
        'dry-run': { type: 'boolean', default: false },
      },
      allowPositionals: true,
      strict: true,
    });
  } catch {
    print({ result: 'usage', usage: RECONCILE_USAGE });
    return 2;
  }
  const universe = args.values.universe?.toLowerCase();
  if (
    args.positionals.length !== 2 ||
    args.positionals[0] !== 'geography' ||
    args.positionals[1] !== 'reconcile-coverage' ||
    (universe !== undefined && !UUID.test(universe))
  ) {
    print({ result: 'usage', usage: RECONCILE_USAGE });
    return 2;
  }
  try {
    const config = readWorkerOperatorConfig(process.env);
    const database = createDatabase<Database>(config.database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    try {
      const dryRun = args.values['dry-run'] === true;
      const result = await reconcileCoverageDirty(database.db, {
        ...(universe === undefined ? {} : { universeId: universe }),
        ...(args.values.unit?.length ? { units: args.values.unit } : {}),
        dryRun,
      });
      print({ command: 'geography reconcile-coverage', result: dryRun ? 'would_mark' : 'marked', ...result });
      return 0;
    } finally {
      await database.close();
    }
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.crashed', { reasonCode: 'reconcile_coverage_failed', error });
    return 1;
  }
}

export const CORRECT_NAMES_USAGE = 'usage: operator.js geography correct-names [--universe <uuid>] [--dry-run]';

/** The options of `geography correct-names`, or `undefined` for anything else: an unknown option, a stray word, a universe that is not a UUID. */
export function parseCorrectNamesArgs(
  argv: readonly string[],
): { readonly universeId: string | undefined; readonly dryRun: boolean } | undefined {
  let args;
  try {
    args = parseArgs({
      args: [...argv],
      options: { universe: { type: 'string' }, 'dry-run': { type: 'boolean', default: false } },
      allowPositionals: true,
      strict: true,
    });
  } catch {
    return undefined;
  }
  if (args.positionals.length !== 2 || args.positionals[0] !== 'geography' || args.positionals[1] !== 'correct-names')
    return undefined;
  const universeId = args.values.universe?.toLowerCase();
  if (universeId !== undefined && !UUID.test(universeId)) return undefined;
  return { universeId, dryRun: args.values['dry-run'] === true };
}

/**
 * `geography correct-names [--universe <uuid>] [--dry-run]` (#929, D-476): puts right the place names stored before a place
 * was only ever called by its catalogue name, without waiting for each person's next reading. It makes every factual place
 * whose label is not its stored name due now (its own `quiet_check_at`, nothing else); the quiet sweep, every 15 minutes, hands
 * those places to the settle, which revises each label to the catalogue name by the rules, with no model and no run, under the
 * person's own lock and authority. Paced by the sweep, safe to run again, and prints one JSON line of counts only
 * `{command, result, universes, places, marked}`. Shared database only. Exit 0 done, 2 bad usage, 1 failure.
 */
export async function correctNamesCommand(argv: readonly string[], print: Print, logEvent: LogEvent): Promise<number> {
  const options = parseCorrectNamesArgs(argv);
  if (options === undefined) {
    print({ result: 'usage', usage: CORRECT_NAMES_USAGE });
    return 2;
  }
  try {
    const config = readWorkerOperatorConfig(process.env);
    const database = createDatabase<Database>(config.database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    try {
      const result = await markNamesDue(database.db, {
        ...(options.universeId === undefined ? {} : { universeId: options.universeId }),
        dryRun: options.dryRun,
      });
      print({ command: 'geography correct-names', result: options.dryRun ? 'would_mark' : 'marked', ...result });
      return 0;
    } finally {
      await database.close();
    }
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.crashed', { reasonCode: 'geography_correct_names_failed', error });
    return 1;
  }
}

export const BACKFILL_GROUPS_USAGE = 'usage: operator.js geography backfill-groups [--dry-run] [--limit <1-1000>]';

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 1000;

/** The options of `geography backfill-groups`, or `undefined` for anything else: an unknown option, a stray word, a limit that is not a whole number from 1 to 1000. */
export function parseBackfillGroupsArgs(
  argv: readonly string[],
): { readonly dryRun: boolean; readonly limit: number } | undefined {
  let args;
  try {
    args = parseArgs({
      args: [...argv],
      options: { 'dry-run': { type: 'boolean', default: false }, limit: { type: 'string' } },
      allowPositionals: true,
      strict: true,
    });
  } catch {
    return undefined;
  }
  if (args.positionals.length !== 2 || args.positionals[0] !== 'geography' || args.positionals[1] !== 'backfill-groups')
    return undefined;
  const limit = args.values.limit === undefined ? DEFAULT_LIMIT : Number(args.values.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) return undefined;
  return { dryRun: args.values['dry-run'] === true, limit };
}

/**
 * `geography backfill-groups [--dry-run] [--limit <1-1000>]` (#871, D-446): groups the stars that formed before grouping
 * existed, at once, instead of at each person's next Cartographer run, which needs new reading. It sends one
 * `geography.backfill-groups` job for each universe that has a star no group holds, at most `--limit` (default 100) per run,
 * oldest first, and prints one JSON line `{command, dryRun, found, queued, more}`. The worker groups under each universe's
 * lock by the same code a run uses: no model, no run, and a new group takes its first star's name until it gains a star.
 * Running it again is harmless: a universe whose stars are all grouped is no longer found. Run it again while it says
 * `"more":true`. Shared database and pg-boss only; its jobs name only universe IDs and epochs. Exit 0 done, 2 bad usage,
 * 1 failure.
 */
export async function backfillGroupsCommand(
  argv: readonly string[],
  print: Print,
  logEvent: LogEvent,
): Promise<number> {
  const options = parseBackfillGroupsArgs(argv);
  if (options === undefined) {
    print({ result: 'usage', usage: BACKFILL_GROUPS_USAGE });
    return 2;
  }
  try {
    const config = readContentOperatorConfig(process.env);
    const database = createDatabase<Database>(config.database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    try {
      const boss = createBoss(config.database, 'producer', { onError: () => undefined, onWarning: () => undefined });
      await boss.start();
      try {
        const sent = await sendBackfillGroups(database.db, boss, options);
        print({ command: 'geography backfill-groups', dryRun: options.dryRun, ...sent });
        return 0;
      } finally {
        await boss.stop({ graceful: true, timeout: 5000 });
      }
    } finally {
      await database.close();
    }
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.crashed', { reasonCode: 'geography_backfill_groups_failed', error });
    return 1;
  }
}
