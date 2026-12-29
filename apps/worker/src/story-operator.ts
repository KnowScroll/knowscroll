import { ConfigurationError, readStoryMakeConfig } from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { createDatabase, makeWithProductionScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { STORY_REQUEST_BOUND, type LookRequest, type ProductionRecipeKey } from '@knowscroll/backend/modules/content';
import {
  makePhotographForLinks,
  makeStoryStills,
  produceScrollUseCase,
} from '@knowscroll/backend/modules/content/nest-providers';
import {
  configuredStoryEyePort,
  configuredStoryPort,
  makeProductionReasoningHarness,
  postgresProductionHarnessPorts,
  productionHarnessSettings,
  type ModelPort,
} from '@knowscroll/backend/reasoning/nest-providers';

/** One picture as the model that sees gets it: under the name the answer has to use. */
const shown = ({ paragraph, jpeg }: LookRequest['stills'][number]) => ({
  mediaType: 'image/jpeg' as const,
  bytes: new Uint8Array(Buffer.from(jpeg, 'base64')),
  label: `Picture ${paragraph}:`,
});

/**
 * `content produce-scroll --writer story --topic <key> [--take <n>] [--resume]`: makes one `scroll-document.v4` in this shell and stores it held
 * for review (D-526). It takes up to an hour, so no queue runs it. A run that broke off goes on with `--resume`: what was answered is not paid
 * again.
 */
export async function produceStoryCommand(
  topic: ProductionRecipeKey,
  take: number,
  resume: boolean,
  source: string,
  print: (line: Readonly<Record<string, unknown>>) => void,
  logEvent: LogEvent,
): Promise<number> {
  const config = readStoryMakeConfig(process.env);
  const { reasoning, stills } = config;
  const model = configuredStoryPort(reasoning);
  if (model === undefined || reasoning.story === undefined)
    throw new ConfigurationError(['KS_REASONING_PROVIDER: story_needs_minimax']);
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
    const harnessOver = (port: ModelPort | undefined) =>
      makeProductionReasoningHarness(
        postgresProductionHarnessPorts({
          db: database.db,
          withProductionScope: withScope,
          enabled: reasoning.productionEnabled,
          model: port,
          logEvent,
          settings: productionHarnessSettings(reasoning, source),
        }),
      );
    const harness = harnessOver(model);
    const produce = produceScrollUseCase({
      db: database.db,
      authority: { scopeId: 'scroll-supply', generation: config.productionGeneration },
      withScope,
      harness,
      model: model.model,
      story: {
        harness,
        model: model.model,
        eyeModel: 'MiniMax-M3',
        eyeFor: (request) => harnessOver(configuredStoryEyePort(reasoning, request, request.stills.map(shown))),
        draw: makeStoryStills(stills),
        photographForLinks: makePhotographForLinks(stills),
        budget: reasoning.story.cap,
      },
    });
    const command = { command: 'content produce-scroll', writer: 'story' };
    print({ ...command, requestBound: STORY_REQUEST_BOUND, outcome: 'starting' });
    const result = await produce(topic, false, abort.signal, resume, take, 'story');
    print({ ...command, ...result });
    return result.outcome === 'published' ? 0 : 2;
  } finally {
    process.off('SIGTERM', stop);
    process.off('SIGINT', stop);
    await database.close();
  }
}
