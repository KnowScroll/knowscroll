import type { Kysely } from 'kysely';
import { createBoss } from '@knowscroll/backend/infrastructure/jobs';
import {
  ConfigurationError,
  readContentOperatorConfig,
  readScrollProductionOperatorConfig,
  type DatabaseSettings,
} from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { createDatabase, type Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  estimateRegeneration,
  libraryRecipes,
  parseProductionRecipe,
  planLibraryProduction,
  planRegeneration,
  REQUEST_BOUND_V3_PER_TOPIC,
  QUEUED_ARMS,
  WRITER_ARMS,
} from '@knowscroll/backend/modules/content';
import type { ProductionRecipeKey, ProductionSend, WriterArm } from '@knowscroll/backend/modules/content';
import {
  admitLibraryContinuityUseCase,
  makeEnqueueScrollProduction,
  readLibraryStatus,
  readProducedStoredRecipeKeys,
  readRegenerationFacts,
} from '@knowscroll/backend/modules/content/nest-providers';

type Print = (result: Record<string, unknown>) => void;

/**
 * Recipes named by `--only a,b,c`, or every recipe of the library plan; `undefined` when a name is not a recipe key. A name may be
 * a stored recipe (`gen-…`, D-412): the shape is checked here, and a key the database does not hold has no standing to report.
 * Stored recipes are never part of the default list: the operator names the ones to make.
 */
function selectedRecipes(only: string | undefined): readonly ProductionRecipeKey[] | undefined {
  if (only === undefined) return libraryRecipes();
  const keys = only.split(',').map((key) => parseProductionRecipe(key.trim()));
  return keys.length > 0 && keys.every((key): key is ProductionRecipeKey => key !== undefined)
    ? [...new Set(keys)]
    : undefined;
}

/**
 * The writer arm `--writer` names (D-477): `minimax` (the default), `anthropic` or `story`; `undefined` for any other value, which the commands
 * refuse before anything is read or sent.
 */
export function writerArmOf(raw: string | undefined): WriterArm | undefined {
  if (raw === undefined) return 'minimax';
  return WRITER_ARMS.find((arm) => arm === raw);
}

/** The same for the commands that send jobs to the queue: a story is never queued. */
function queuedArmOf(raw: string | undefined): WriterArm | undefined {
  const arm = writerArmOf(raw);
  return arm === 'story' ? undefined : arm;
}

/** Sends the production job of each take through the producer queue; a job already queued or running is not doubled. */
async function sendProduction(database: DatabaseSettings, sends: readonly ProductionSend[], arm: WriterArm) {
  const boss = createBoss(database, 'producer', { onError: () => undefined, onWarning: () => undefined });
  await boss.start();
  try {
    const enqueue = makeEnqueueScrollProduction(boss);
    const queued: ProductionSend[] = [];
    const alreadyQueued: ProductionSend[] = [];
    for (const send of sends) {
      const sent = await enqueue(send.recipe, send.take, 0, arm);
      (sent === 'queued' ? queued : alreadyQueued).push(send);
    }
    return { queued, alreadyQueued };
  } finally {
    await boss.stop({ graceful: true, timeout: 5000 });
  }
}

/**
 * `content produce-library [--only <keys>] [--interactive-first] [--dry-run]`: seeds the library
 * through the same `content.produce-scroll` jobs Quartermaster sends. Recipes that already have a
 * Scroll, or that cannot be taken again, are listed as skipped; a rejected recipe gets its next take
 * (at most three) and is listed under `retaking`. Nothing is produced here: a worker with the
 * production grant runs the jobs. The shared database only; no provider and
 * no personal root.
 */
export async function produceLibraryCommand(
  options: {
    readonly only?: string;
    readonly interactiveFirst: boolean;
    readonly dryRun: boolean;
    /** `--writer`: whose version the jobs name (D-477). */
    readonly writer?: string;
  },
  print: Print,
  logEvent: LogEvent,
): Promise<number> {
  const arm = queuedArmOf(options.writer);
  if (arm === undefined) {
    print({ result: 'writer_refused', writers: QUEUED_ARMS });
    return 2;
  }
  const recipes = selectedRecipes(options.only);
  if (recipes === undefined) {
    print({ result: 'recipe_refused' });
    return 2;
  }
  try {
    const config = readContentOperatorConfig(process.env);
    const database = createDatabase<Database>(config.database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    try {
      const plan = planLibraryProduction(await readLibraryStatus(database.db, recipes, arm), {
        interactiveFirst: options.interactiveFirst,
      });
      if (options.dryRun) {
        print({
          command: 'content produce-library',
          writer: arm,
          dryRun: true,
          wouldQueue: plan.queue,
          retaking: plan.queue.filter((send) => send.take > 1),
          skipped: plan.skipped,
        });
        return 0;
      }
      const { queued, alreadyQueued } = await sendProduction(config.database, plan.queue, arm);
      print({
        command: 'content produce-library',
        writer: arm,
        queued,
        alreadyQueued,
        retaking: queued.filter((send) => send.take > 1),
        skipped: plan.skipped,
      });
      return 0;
    } finally {
      await database.close();
    }
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.crashed', { reasonCode: 'produce_library_failed', error });
    return 1;
  }
}

/**
 * `content regenerate --only <keys> [--writer minimax|anthropic] [--dry-run | --estimate]` (D-197, D-477): makes another take of a
 * v2 or document v3 library recipe whose Scroll is already served, through the same `content.produce-scroll` job. The new take is stored
 * held and served to nobody until `content release`; the served Scroll keeps serving. A recipe has three takes per production version, and
 * since D-477 each writer has a version of its own, so `--writer anthropic` sends the Sonnet writer's takes (its own three) and never
 * spends one of MiniMax's. A running take is sent again to resume it. Every other recipe is skipped with the reason
 * (`not_published`, `held`, `spent`, `stopped`, `not_v2`). `--only` is required: regeneration is never a sweep of the library; it may be
 * `all-published` to name every recipe whose Scroll is served. Nothing is produced here: a worker with the production grant (and, for the
 * Sonnet writer, the world's `KS_SCROLL_WRITER_ANTHROPIC_ENABLED` switch and key) runs the jobs. The shared database only; no provider and
 * no personal root.
 *
 * `--estimate` (with any writer, meant for `--writer anthropic`) sends nothing and calls no model: it prints, per recipe and in total, what
 * the takes it would send are expected to cost in the writer's tokens and in dollars, from the real token counts of the MiniMax take that wrote
 * each served Scroll, and the MiniMax support-check requests that would follow (`regeneration-estimate.ts`). It does not need the
 * Anthropic key.
 */
export async function regenerateCommand(
  options: {
    readonly only?: string;
    readonly dryRun: boolean;
    readonly estimate?: boolean;
    readonly writer?: string;
  },
  print: Print,
  logEvent: LogEvent,
): Promise<number> {
  const arm = queuedArmOf(options.writer);
  if (arm === undefined) {
    print({ result: 'writer_refused', writers: QUEUED_ARMS });
    return 2;
  }
  const usage = 'content regenerate --only <keys|all-published> [--writer minimax|anthropic] [--dry-run | --estimate]';
  if (options.estimate === true && options.dryRun) {
    print({ result: 'usage', usage, problem: 'estimate_and_dry_run_are_alternatives' });
    return 2;
  }
  const allPublished = options.only === 'all-published';
  const named = options.only === undefined || allPublished ? undefined : selectedRecipes(options.only);
  if (options.only === undefined || (!allPublished && named === undefined)) {
    print({ result: options.only === undefined ? 'usage' : 'recipe_refused', usage });
    return 2;
  }
  try {
    // The estimate also reads the caps (to say how many days a rewrite takes), so it reads the production operator's settings: the same
    // variables, and no key is needed for them unless a provider is switched on.
    const estimating = options.estimate === true;
    const production = estimating ? readScrollProductionOperatorConfig(process.env) : undefined;
    const config = production ?? readContentOperatorConfig(process.env);
    const database = createDatabase<Database>(config.database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    try {
      const recipes: readonly ProductionRecipeKey[] = allPublished
        ? await allPublishedRecipes(database.db, arm)
        : (named ?? []);
      const standing = await readLibraryStatus(database.db, recipes, arm);
      const plan = planRegeneration(standing);
      const resuming = plan.queue.filter(
        (send) => standing.find((row) => row.recipe === send.recipe)?.regeneration === 'running',
      );
      if (production !== undefined) {
        const facts = await readRegenerationFacts(
          database.db,
          plan.queue.map((send) => send.recipe),
        );
        const reasoning = production.reasoning;
        const estimate = estimateRegeneration(facts, {
          writerRequestsPerDay: reasoning.anthropic?.writerCap.requestsPerDay ?? 150,
          // The support check is background work: it stops at the lower of its role cap and the background share of the production scope.
          checkerRequestsPerDay: Math.min(
            reasoning.caps.roleDefault.requestsPerDay,
            Math.floor((reasoning.caps.productionScope.requestsPerDay * reasoning.backgroundSharePercent) / 100),
          ),
        });
        print({
          command: 'content regenerate',
          estimate: true,
          writer: arm,
          note: 'No model was called and nothing was sent. Sizes come from the MiniMax takes that wrote the served Scrolls; the `high` figures allow for Sonnet counting more tokens and thinking more. The first wave replaces these with real numbers.',
          wouldQueue: plan.queue,
          resuming,
          skipped: plan.skipped,
          ...estimate,
        });
        return 0;
      }
      if (options.dryRun) {
        print({
          command: 'content regenerate',
          writer: arm,
          dryRun: true,
          requestBoundPerTake: REQUEST_BOUND_V3_PER_TOPIC,
          wouldQueue: plan.queue,
          resuming,
          skipped: plan.skipped,
        });
        return 0;
      }
      const { queued, alreadyQueued } = await sendProduction(config.database, plan.queue, arm);
      print({
        command: 'content regenerate',
        writer: arm,
        requestBoundPerTake: REQUEST_BOUND_V3_PER_TOPIC,
        queued,
        alreadyQueued,
        resuming,
        skipped: plan.skipped,
      });
      return 0;
    } finally {
      await database.close();
    }
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.crashed', { reasonCode: 'regenerate_failed', error });
    return 1;
  }
}

/** Every recipe whose Scroll is served: the plan's code recipes that read as published, and the stored recipes the database holds as produced. */
async function allPublishedRecipes(db: Kysely<Database>, arm: WriterArm): Promise<readonly ProductionRecipeKey[]> {
  const stored = (await readProducedStoredRecipeKeys(db)).flatMap((key) => parseProductionRecipe(key) ?? []);
  const candidates = [...libraryRecipes(), ...stored];
  const standing = await readLibraryStatus(db, candidates, arm);
  return standing.filter((row) => row.revision !== undefined).map((row) => row.recipe);
}

/**
 * `content production-status [--only <keys>]`: every recipe with its state, its Scroll's asset and
 * revision once admitted, and the paid attempts its job holds. A v2 recipe also shows its regeneration
 * state, the takes it has left at this production version and what the answer check said about its
 * latest take. Read-only.
 */
export async function productionStatusCommand(
  options: { readonly only?: string; readonly writer?: string },
  print: Print,
  logEvent: LogEvent,
): Promise<number> {
  const arm = writerArmOf(options.writer);
  if (arm === undefined) {
    print({ result: 'writer_refused', writers: WRITER_ARMS });
    return 2;
  }
  const recipes = selectedRecipes(options.only);
  if (recipes === undefined) {
    print({ result: 'recipe_refused' });
    return 2;
  }
  try {
    const config = readContentOperatorConfig(process.env);
    const database = createDatabase<Database>(config.database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    try {
      const standing = await readLibraryStatus(database.db, recipes, arm);
      const counts: Record<string, number> = {};
      for (const row of standing) counts[row.state] = (counts[row.state] ?? 0) + 1;
      print({ command: 'content production-status', writer: arm, counts, recipes: standing });
      return 0;
    } finally {
      await database.close();
    }
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.crashed', { reasonCode: 'production_status_failed', error });
    return 1;
  }
}

/**
 * `content admit-continuity [--dry-run]`: admits the library plan's series (Part tabs) and related
 * moves (Related tabs) between the Scrolls that are published, and lists what it skipped because an
 * end is not published yet. Idempotent. Shared content only: no provider, no personal root.
 */
export async function admitContinuityCommand(
  options: { readonly dryRun: boolean },
  print: Print,
  logEvent: LogEvent,
): Promise<number> {
  try {
    const config = readContentOperatorConfig(process.env);
    const database = createDatabase<Database>(config.database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    try {
      const summary = await admitLibraryContinuityUseCase(database.db)(options);
      print({ command: 'content admit-continuity', ...summary });
      return 0;
    } finally {
      await database.close();
    }
  } catch (error) {
    if (error instanceof ConfigurationError) logEvent('config.invalid', { problems: error.problems });
    else logEvent('process.crashed', { reasonCode: 'admit_continuity_failed', error });
    return 1;
  }
}
