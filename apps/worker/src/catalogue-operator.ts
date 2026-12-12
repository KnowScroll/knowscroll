import { ConfigurationError, readContentOperatorConfig } from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { createDatabase, type Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  catalogueStatus,
  isCatalogueQuestion,
  setCatalogueQuestion,
  syncCatalogue,
} from '@knowscroll/backend/modules/content/nest-providers';

type Print = (result: Record<string, unknown>) => void;

const CATALOGUE_USAGE =
  'content catalogue sync [--dry-run] | content catalogue status | content catalogue set-question --node <id> --question <text> [--dry-run]';

/**
 * `content catalogue sync [--dry-run]` and `content catalogue status` (#674, D-419): the topic catalogue is data in Postgres,
 * released in numbered steps, and the library plan in TypeScript is its authoring source. `sync` imports the plan as the next
 * release (a topic added to the plan is a topic added with no deploy of the code that reads it) and makes servable the topics whose
 * supply has been released; `--dry-run` says what it would do and writes nothing. Running it twice makes one release. `status`
 * prints the current release and counts. Shared content only: no provider, no personal root, no network. Output is counts and
 * codes, never a label, meaning or reader.
 *
 * `content catalogue set-question --node <id> --question <text> [--dry-run]` (#976, D-490) sets or changes the question of one system or
 * topic by a release made by the operator: the sentence a galaxy's black hole shows. It refuses a facet, a retired node, an id the
 * catalogue does not hold and a text that is not one short question ending in "?" (exit 2, nothing written), and makes no release when
 * the node already has the question. `--dry-run` says what it would do. Output is codes and release numbers, never the text.
 *
 * Exit status: 0 done, 2 refused (a change code did not admit; nothing was written) or bad usage, 1 a failure.
 */
export async function catalogueCommand(
  options: {
    readonly subcommand: string | undefined;
    readonly dryRun: boolean;
    readonly node?: string | undefined;
    readonly question?: string | undefined;
  },
  print: Print,
  logEvent: LogEvent,
): Promise<number> {
  if (options.subcommand !== 'sync' && options.subcommand !== 'status' && options.subcommand !== 'set-question') {
    print({ result: 'usage', usage: CATALOGUE_USAGE });
    return 2;
  }
  const { node, question } = options;
  if (options.subcommand === 'set-question') {
    if (node === undefined || node === '' || question === undefined) {
      print({ result: 'usage', usage: CATALOGUE_USAGE });
      return 2;
    }
    // Refused before the database is opened: a text that is not one short question is never sent anywhere.
    if (!isCatalogueQuestion(question)) {
      print({ command: 'content catalogue set-question', result: 'refused', refusal: 'question_shape' });
      return 2;
    }
  }
  try {
    const config = readContentOperatorConfig(process.env);
    const database = createDatabase<Database>(config.database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    try {
      if (options.subcommand === 'status') {
        print({ command: 'content catalogue status', ...(await catalogueStatus(database.db)) });
        return 0;
      }
      if (options.subcommand === 'set-question') {
        const done = await setCatalogueQuestion(database.db, {
          nodeId: node!,
          question: question!,
          dryRun: options.dryRun,
        });
        print({ command: 'content catalogue set-question', ...done });
        return done.result === 'refused' ? 2 : 0;
      }
      const summary = await syncCatalogue(database.db, { dryRun: options.dryRun });
      print({ command: 'content catalogue sync', ...summary });
      return summary.plan === 'refused' ? 2 : 0;
    } finally {
      await database.close();
    }
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.crashed', { reasonCode: 'catalogue_command_failed', error });
    return 1;
  }
}
