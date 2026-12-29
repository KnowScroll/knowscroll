import type { Kysely } from 'kysely';
import { createBoss } from '@knowscroll/backend/infrastructure/jobs';
import {
  ConfigurationError,
  readContentOperatorConfig,
  type DatabaseSettings,
} from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import { createDatabase, type Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  libraryRecipes,
  parseProductionRecipe,
  planLibraryProduction,
  planRegeneration,
  STORY_REQUEST_BOUND,
} from '@knowscroll/backend/modules/content';
import type { ProductionRecipeKey, ProductionSend } from '@knowscroll/backend/modules/content';
import {
  admitLibraryContinuityUseCase,
  makeEnqueueScrollProduction,
  readLibraryStatus,
  readProducedStoredRecipeKeys,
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

/** Sends the production job of each take through the producer queue; a job already queued or running is not doubled. */
async function sendProduction(database: DatabaseSettings, sends: readonly ProductionSend[]) {
  const boss = createBoss(database, 'producer', { onError: () => undefined, onWarning: () => undefined });
  await boss.start();
  try {
    const enqueue = makeEnqueueScrollProduction(boss);
    const queued: ProductionSend[] = [];
    const alreadyQueued: ProductionSend[] = [];
    for (const send of sends) {
      const sent = await enqueue(send.recipe, send.take);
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
  },
  print: Print,
  logEvent: LogEvent,
): Promise<number> {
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
      const plan = planLibraryProduction(await readLibraryStatus(database.db, recipes), {
        interactiveFirst: options.interactiveFirst,
      });
      if (options.dryRun) {
        print({
          command: 'content produce-library',
          dryRun: true,
          wouldQueue: plan.queue,
          retaking: plan.queue.filter((send) => send.take > 1),
          skipped: plan.skipped,
        });
        return 0;
      }
      const { queued, alreadyQueued } = await sendProduction(config.database, plan.queue);
      print({
        command: 'content produce-library',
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
 * `content regenerate --only <keys> [--dry-run]` (D-197): makes another take of a library recipe whose Scroll is a story already and is served,
 * through the same `content.produce-scroll` job. The new take is stored held and served to nobody until `content release`; the served Scroll keeps
 * serving. A recipe has three takes per production version. A running take is sent again to resume it. Every other recipe is skipped with the
 * reason (`not_published`, `held`, `spent`, `stopped`). `--only` is required: regeneration is never a sweep of the library; it may be
 * `all-published` to name every recipe whose story is served. Nothing is produced here: a worker with the production grant and a budget for stories
 * runs the jobs. The shared database only; no provider and no personal root.
 */
export async function regenerateCommand(
  options: {
    readonly only?: string;
    readonly dryRun: boolean;
  },
  print: Print,
  logEvent: LogEvent,
): Promise<number> {
  const usage = 'content regenerate --only <keys|all-published> [--dry-run]';
  const allPublished = options.only === 'all-published';
  const named = options.only === undefined || allPublished ? undefined : selectedRecipes(options.only);
  if (options.only === undefined || (!allPublished && named === undefined)) {
    print({ result: options.only === undefined ? 'usage' : 'recipe_refused', usage });
    return 2;
  }
  try {
    const config = readContentOperatorConfig(process.env);
    const database = createDatabase<Database>(config.database, {
      onIdleClientError: (error) => logEvent('database.idle_client_error', { error }),
    });
    try {
      const recipes: readonly ProductionRecipeKey[] = allPublished
        ? await allPublishedRecipes(database.db)
        : (named ?? []);
      const standing = await readLibraryStatus(database.db, recipes);
      const plan = planRegeneration(standing);
      const resuming = plan.queue.filter(
        (send) => standing.find((row) => row.recipe === send.recipe)?.regeneration === 'running',
      );
      if (options.dryRun) {
        print({
          command: 'content regenerate',
          dryRun: true,
          requestBoundPerTake: STORY_REQUEST_BOUND,
          wouldQueue: plan.queue,
          resuming,
          skipped: plan.skipped,
        });
        return 0;
      }
      const { queued, alreadyQueued } = await sendProduction(config.database, plan.queue);
      print({
        command: 'content regenerate',
        requestBoundPerTake: STORY_REQUEST_BOUND,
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
async function allPublishedRecipes(db: Kysely<Database>): Promise<readonly ProductionRecipeKey[]> {
  const stored = (await readProducedStoredRecipeKeys(db)).flatMap((key) => parseProductionRecipe(key) ?? []);
  const candidates = [...libraryRecipes(), ...stored];
  const standing = await readLibraryStatus(db, candidates);
  return standing.filter((row) => row.revision !== undefined).map((row) => row.recipe);
}

/**
 * `content production-status [--only <keys>]`: every recipe with its state, its Scroll's asset and
 * revision once admitted, and the paid attempts its job holds. A v2 recipe also shows its regeneration
 * state, the takes it has left at this production version and what the answer check said about its
 * latest take. Read-only.
 */
export async function productionStatusCommand(
  options: { readonly only?: string },
  print: Print,
  logEvent: LogEvent,
): Promise<number> {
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
      const standing = await readLibraryStatus(database.db, recipes);
      const counts: Record<string, number> = {};
      for (const row of standing) counts[row.state] = (counts[row.state] ?? 0) + 1;
      print({ command: 'content production-status', counts, recipes: standing });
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
