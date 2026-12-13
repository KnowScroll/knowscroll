import { parseArgs } from 'node:util';
import {
  ConfigurationError,
  readContentOperatorConfig,
  readWorkerOperatorConfig,
} from '@knowscroll/backend/infrastructure/config';
import { createBoss, makeEnqueueInTransaction } from '@knowscroll/backend/infrastructure/jobs';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { createDatabase, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { sendOperatorJobs } from '@knowscroll/backend/modules/matchmaker/nest-providers';

type Print = (result: Record<string, unknown>) => void;

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const USAGE = 'matchmaker run-now | matchmaker force --accounts <uuid>,<uuid>,<uuid>,<uuid>';

/** The accounts of `--accounts`, or `undefined` when the list is not two to eight different UUIDs. */
export function parseAccounts(value: string | undefined): readonly string[] | undefined {
  if (value === undefined) return undefined;
  const accounts = value.split(',').map((account) => account.trim().toLowerCase());
  return accounts.length >= 2 &&
    accounts.length <= 8 &&
    accounts.every((id) => uuidPattern.test(id)) &&
    new Set(accounts).size === accounts.length
    ? accounts
    : undefined;
}

/**
 * `matchmaker <command>` (Rooms v6, #965): the operator's controls over matching. Both only send a job; the worker does the work, so a
 * person is checked in their own scope exactly as every night, and no room is written from here.
 *
 *   matchmaker run-now                       the nightly match now: groups people and queues a room to be written for each of the first
 *                                            `KS_MATCHMAKER_ROOMS_PER_NIGHT` groups. Runs in every world.
 *   matchmaker force --accounts a,b,c,d      one room now for these accounts. Each must be opted in, hold a claimed profile, record, have
 *                                            room for another engine room and not be blocked with one another or all friends; only the
 *                                            closeness ranking and the nightly limit are skipped. Dev, stage, ci and local only.
 *
 * One JSON line `{command, result: "queued"}`, or `usage`. Exit 0 done, 2 bad usage, 1 failure. Every run is recorded as the event
 * `rooms.operator_action` with who ran it. Shared database and pg-boss only.
 */
export async function matchmakerCommand(
  args: readonly string[],
  print: Print,
  logEvent: LogEvent,
  source = 'cli:unknown',
): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...args],
      options: { accounts: { type: 'string' } },
      allowPositionals: true,
      strict: true,
    });
  } catch {
    print({ result: 'usage', usage: USAGE });
    return 2;
  }
  const [command] = parsed.positionals;
  const accounts = parseAccounts(parsed.values.accounts);
  const isRunNow = command === 'run-now' && parsed.positionals.length === 1 && parsed.values.accounts === undefined;
  const isForce = command === 'force' && parsed.positionals.length === 1 && accounts !== undefined;
  if (!isRunNow && !isForce) {
    print({ result: 'usage', usage: USAGE });
    return 2;
  }
  try {
    // Forcing a room makes a room for named test accounts: that is for the worlds that have test accounts, and never live.
    const config = isForce ? readContentOperatorConfig(process.env) : readWorkerOperatorConfig(process.env);
    const database = createDatabase<Database>(config.database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    try {
      const boss = createBoss(config.database, 'producer', { onError: () => undefined, onWarning: () => undefined });
      await boss.start();
      try {
        const send = sendOperatorJobs({ db: database.db, enqueueInTransaction: makeEnqueueInTransaction(boss) });
        if (isForce) await send.force(accounts);
        else await send.runNow();
        // A forced room names accounts: the event says how many, never which.
        logEvent('rooms.operator_action', {
          outcome: `${isForce ? 'force' : 'run-now'}:queued`,
          reasonCode: source,
          ...(isForce ? { count: accounts.length } : {}),
        });
        print({ command: `matchmaker ${command}`, result: 'queued' });
        return 0;
      } finally {
        await boss.stop({ graceful: true, timeout: 5000 });
      }
    } finally {
      await database.close();
    }
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.crashed', { reasonCode: 'matchmaker_command_failed', error });
    return 1;
  }
}
