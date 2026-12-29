import { ConfigurationError, readStoryMakeConfig } from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { createDatabase, makeWithProductionScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { STORY_REQUEST_BOUND, type ProductionRecipeKey } from '@knowscroll/backend/modules/content';
import { produceScrollUseCase } from '@knowscroll/backend/modules/content/nest-providers';
import { storyArmOf } from './story-arm.js';

/**
 * `content produce-scroll --topic <key> [--take <n>] [--resume]`: makes one `scroll-document.v4` in this shell and stores it held for review
 * (D-526), the same work a worker does for a queued job. It takes about an hour. A run that broke off goes on with `--resume`: what was answered
 * is not paid again.
 */
export async function produceStoryCommand(
  topic: ProductionRecipeKey,
  take: number,
  resume: boolean,
  source: string,
  print: (line: Readonly<Record<string, unknown>>) => void,
  logEvent: LogEvent,
): Promise<number> {
  const { reasoning, stills, ...config } = readStoryMakeConfig(process.env);
  const database = createDatabase<Database>(config.database, {
    onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
  });
  const abort = new AbortController();
  const stop = () => abort.abort();
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  try {
    const withScope = makeWithProductionScope(database.db, {
      enabled: reasoning.productionEnabled,
      lockTimeoutMs: config.scopeLockTimeoutMs,
    });
    const story = storyArmOf({ db: database.db, withScope, reasoning, stills, source, logEvent });
    if (story === undefined) throw new ConfigurationError(['KS_REASONING_PROVIDER: story_needs_minimax']);
    const produce = produceScrollUseCase({
      db: database.db,
      authority: { scopeId: 'scroll-supply', generation: config.productionGeneration },
      withScope,
      harness: story.harness,
      model: story.model,
      story,
    });
    const command = { command: 'content produce-scroll' };
    print({ ...command, requestBound: STORY_REQUEST_BOUND, outcome: 'starting' });
    const result = await produce(topic, false, abort.signal, resume, take);
    print({ ...command, ...result });
    return result.outcome === 'published' ? 0 : 2;
  } finally {
    process.off('SIGTERM', stop);
    process.off('SIGINT', stop);
    await database.close();
  }
}
