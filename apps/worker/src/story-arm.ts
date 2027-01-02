import { setTimeout } from 'node:timers/promises';
import type { Kysely } from 'kysely';
import type { ReasoningSettings, StoryStillSettings } from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import type { LookRequest } from '@knowscroll/backend/modules/content';
import {
  makePhotographForLinks,
  makeProgramRecorder,
  makeStoryStills,
  type produceScrollUseCase,
} from '@knowscroll/backend/modules/content/nest-providers';
import type { WithProductionScope } from '@knowscroll/backend/reasoning';
import {
  askingInPlainWords,
  configuredStoryEyePort,
  configuredStoryPort,
  makeProductionReasoningHarness,
  postgresProductionHarnessPorts,
  productionHarnessSettings,
  type ModelPort,
} from '@knowscroll/backend/reasoning/nest-providers';

type StoryArm = NonNullable<Parameters<typeof produceScrollUseCase>[0]['story']>;

/** One picture as the model that sees gets it: under the name the answer has to use. */
const shown = ({ paragraph, jpeg }: LookRequest['stills'][number]) => ({
  mediaType: 'image/jpeg' as const,
  bytes: new Uint8Array(Buffer.from(jpeg, 'base64')),
  label: `Picture ${paragraph}:`,
});

/**
 * What makes a story (D-526): the model that writes over the streamed port, the model that sees, and the Chrome that draws. `undefined` where the
 * world gives stories no budget or has no provider for them: such a process makes none.
 */
export function storyArmOf(deps: {
  readonly db: Kysely<Database>;
  readonly withScope: WithProductionScope;
  readonly reasoning: ReasoningSettings;
  readonly stills: StoryStillSettings | undefined;
  /** Who sends the questions, for the ledger. */
  readonly source: string;
  readonly logEvent: LogEvent;
}): StoryArm | undefined {
  const { reasoning, stills } = deps;
  const model = configuredStoryPort(reasoning);
  if (model === undefined || reasoning.story === undefined || stills === undefined) return undefined;
  const harnessOver = (port: ModelPort | undefined) =>
    makeProductionReasoningHarness(
      postgresProductionHarnessPorts({
        db: deps.db,
        withProductionScope: deps.withScope,
        enabled: reasoning.productionEnabled,
        model: port,
        logEvent: deps.logEvent,
        settings: productionHarnessSettings(reasoning, deps.source),
      }),
    );
  return {
    harness: harnessOver(model),
    programmerFor: (request) => harnessOver(askingInPlainWords(model, request)),
    model: model.model,
    eyeModel: 'MiniMax-M3',
    eyeFor: (request) => harnessOver(configuredStoryEyePort(reasoning, request, request.stills.map(shown))),
    photographer: () => makeStoryStills(stills),
    record: makeProgramRecorder(stills),
    photographForLinks: makePhotographForLinks(stills),
    budget: reasoning.story.cap,
    wait: (milliseconds, signal) => setTimeout(milliseconds, undefined, { signal }),
  };
}
