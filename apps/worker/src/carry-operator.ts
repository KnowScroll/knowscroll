import { readFile } from 'node:fs/promises';
import { ConfigurationError, readContentOperatorConfig } from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { createDatabase, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { makeCarryStory } from '@knowscroll/backend/modules/content/nest-providers';

/** What the file holds, or `undefined` when it cannot be read as JSON. */
async function contentOf(file: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * `content carry-story <file> [--dry-run] [--with-doubts]` (D-538): puts a finished story from a file into this world's library, held for review.
 * A story that is there already is said to be so and ends well. The shared database only; no provider and no personal root.
 */
export async function carryStoryCommand(
  options: {
    readonly file: string;
    readonly dryRun: boolean;
    readonly withDoubts: boolean;
    readonly carriedBy: string;
  },
  print: (result: Record<string, unknown>) => void,
  logEvent: LogEvent,
): Promise<number> {
  const { file, ...request } = options;
  const command = { command: 'content carry-story', dryRun: options.dryRun };
  try {
    const config = readContentOperatorConfig(process.env);
    const content = await contentOf(file);
    if (content === undefined) {
      print({ ...command, outcome: 'refused', codes: ['file_unreadable'] });
      return 2;
    }
    const database = createDatabase<Database>(config.database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    try {
      const result = await makeCarryStory(database.db)({ file: content, ...request });
      print({ ...command, ...result });
      return result.outcome === 'refused' ? 2 : 0;
    } finally {
      await database.close();
    }
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.crashed', { reasonCode: 'carry_story_failed', error });
    return 1;
  }
}
