import { parseArgs } from 'node:util';
import { ConfigurationError, readWorkerOperatorConfig } from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { createDatabase, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { accessReportFor, grantAdminFor } from '@knowscroll/backend/modules/access/nest-providers';
import { accountFinderFor } from '@knowscroll/backend/modules/identity/nest-providers';

type Print = (result: Record<string, unknown>) => void;
type Command =
  | { readonly name: 'report' }
  | { readonly name: 'grant-admin'; readonly who: { readonly email: string } | { readonly account: string } };

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const USAGE = 'access grant-admin (--email <address> | --account <uuid>) | access report';

/** The command and its options, or `undefined` when they are not one of the two. */
export function parseAccessCommand(args: readonly string[]): Command | undefined {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...args],
      options: { email: { type: 'string' }, account: { type: 'string' } },
      allowPositionals: true,
      strict: true,
    });
  } catch {
    return undefined;
  }
  const { email, account } = parsed.values;
  const [name, ...more] = parsed.positionals;
  if (name === undefined || more.length > 0) return undefined;
  switch (name) {
    case 'report':
      return email === undefined && account === undefined ? { name: 'report' } : undefined;
    case 'grant-admin':
      if (email !== undefined && account === undefined) return { name: 'grant-admin', who: { email } };
      if (account !== undefined && email === undefined && uuidPattern.test(account.toLowerCase()))
        return { name: 'grant-admin', who: { account: account.toLowerCase() } };
      return undefined;
    default:
      return undefined;
  }
}

/**
 * `access <command>` (#1132, D-522): feature control from a server shell, in every world.
 *
 *   access grant-admin --email <address>   puts the active account with this address into `admin`: the first admin, and the way back in
 *   access grant-admin --account <uuid>    the same by account ID
 *   access report                          each feature: who has it, since when and for how many days, and the mark for its switch
 *
 * One JSON line. It names no person: neither the address nor the account is printed, logged or stored beside the change. Exit 0 done
 * (also when the person already is an admin), 2 bad usage or no such active account, 1 failure.
 */
export async function accessCommand(
  args: readonly string[],
  print: Print,
  logEvent: LogEvent,
  source: string,
): Promise<number> {
  const command = parseAccessCommand(args);
  if (command === undefined) {
    print({ result: 'usage', usage: USAGE });
    return 2;
  }
  try {
    const database = createDatabase<Database>(readWorkerOperatorConfig(process.env).database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    try {
      if (command.name === 'report') {
        print({ command: 'access report', ...(await accessReportFor(database.db)()) });
        return 0;
      }
      const { who } = command;
      const accountId = 'account' in who ? who.account : await accountFinderFor(database.db)(who.email);
      const result =
        accountId === undefined ? 'person_missing' : await grantAdminFor(database.db, logEvent)(accountId, source);
      print({ command: 'access grant-admin', result });
      return result === 'person_missing' ? 2 : 0;
    } finally {
      await database.close();
    }
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.crashed', { reasonCode: 'access_command_failed', error });
    return 1;
  }
}
