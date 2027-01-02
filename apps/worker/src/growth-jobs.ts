import type { Kysely } from 'kysely';
import { jobConsumer, type JobConsumer } from '@knowscroll/backend/infrastructure/jobs';
import type { WorkerConfig } from '@knowscroll/backend/infrastructure/config';
import { uuidv7 } from '@knowscroll/backend/infrastructure/ids';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  chooseScrollRecipeIn,
  countFreshPages,
  fetchResearchPage,
  makeCatalogue,
  makeEnqueueScrollProduction,
  makeFindPages,
  makeProposeRecipes,
  readGapRecipes,
  readRecipeStates,
  readReleasedCoverage,
  serperSearch,
  showServableTopics,
} from '@knowscroll/backend/modules/content/nest-providers';
import { briefGapQueue, scanGapsQueue } from '@knowscroll/backend/modules/supply';
import {
  catalogueTopics,
  gapBriefLock,
  gapBriefStore,
  gapScanStore,
  growthStore,
  makeBriefGaps,
  makeScanGaps,
  proposalOf,
} from '@knowscroll/backend/modules/supply/nest-providers';
import type { ProductionReasoningHarness, WithProductionScope } from '@knowscroll/backend/reasoning';

/**
 * Whether the gap loop looks for new pages by web search: the world turned search on, gave it a daily cap above 0, and the key was read. Any one
 * missing and the brief pass does exactly what it did before search existed: it does not even read the library for it.
 */
export const pageSearchRuns = (config: Pick<WorkerConfig, 'researchSearch'>): boolean =>
  config.researchSearch.enabled && config.researchSearch.dailyCap > 0 && config.researchSearch.serper !== undefined;

/**
 * The gap loop's two scheduled consumers (#674, D-414): `supply.scan-gaps` (SQL only) and `supply.brief-gap` (background class: it asks
 * the brief role through the production harness and commissions production of what code accepts, held for review). Both are registered
 * on every worker and both do nothing while `KS_SUPPLY_GROWTH_ENABLED` is off, so a world that leaves it off keeps its cron
 * jobs short and harmless; the brief job also needs a world that makes stories (`WorkerConfig.makesStories`), because it orders them. They log counts only.
 *
 * Where search is on (`KS_RESEARCH_SEARCH_ENABLED=1` and a daily cap above 0, #895) the brief job also looks for new research pages before it
 * asks the brief role about a shallow planet or an empty facet that has no unused eligible page: once a UTC day for a planet, within the cap,
 * only on the research host list, one provider call at a time outside any transaction (`content.pages_found` logs counts). A shallow planet that
 * still has no unused eligible page after the look is not briefed (D-458; the pass counts it and logs `no_fresh_pages`).
 */
export function gapLoopConsumers(deps: {
  readonly config: WorkerConfig;
  readonly db: Kysely<Database>;
  readonly boss: Parameters<typeof makeEnqueueScrollProduction>[0];
  readonly harness: ProductionReasoningHarness;
  readonly withScope: WithProductionScope;
  readonly logEvent: LogEvent;
}): readonly JobConsumer<unknown>[] {
  const { config, db, logEvent } = deps;
  const catalogue = makeCatalogue(db);
  const scan = makeScanGaps({
    readCatalogue: async () => catalogueTopics(await catalogue.current()),
    enabled: config.supplyGrowthEnabled,
    depthTarget: config.supplyGapDepthTarget,
    maxRounds: config.supplyGapMaxRounds,
    store: gapScanStore(db),
    readCoverage: () => readReleasedCoverage(db),
    readRecipeStates: (keys) => readRecipeStates(db, keys),
    now: () => new Date(),
    newId: uuidv7,
  });
  const propose = makeProposeRecipes({
    db,
    authority: { scopeId: 'scroll-supply', generation: config.scrollProductionGeneration },
    withScope: deps.withScope,
    harness: deps.harness,
  });
  const enqueueProduction = makeEnqueueScrollProduction(deps.boss);
  const { serper } = config.researchSearch;
  const findPages = pageSearchRuns(config)
    ? makeFindPages({
        db,
        search: serper === undefined ? undefined : serperSearch(serper),
        read: (url) => fetchResearchPage(url),
        dailyCap: config.researchSearch.dailyCap,
      })
    : undefined;
  const brief = makeBriefGaps({
    enabled: config.supplyGrowthEnabled && config.makesStories,
    growthDailyCap: config.supplyGrowthDailyCap,
    lock: gapBriefLock(db),
    store: gapBriefStore(db),
    // Create's decision reads the library on the transaction that holds the commissioning lock; the planning reads use the pool.
    growth: growthStore(db, { readRecipes: readGapRecipes, chooseRecipe: chooseScrollRecipeIn }),
    readGapRecipes: (target) => readGapRecipes(db, target),
    ...(findPages === undefined
      ? {}
      : {
          // A failure of search never stops the pass. What it leaves is counted by code from the library either way: a shallow planet is
          // briefed only when that count is above 0 (D-458); a count that cannot be read answers 0, which leaves the gap as it is.
          findPages: async (target: { readonly topicId: string; readonly facetId?: string }, signal: AbortSignal) => {
            try {
              const result = await findPages({ ...target, purpose: 'gap_loop', onlyIfNeeded: true }, signal);
              if (result.kind === 'done')
                logEvent('content.pages_found', {
                  outcome: 'done',
                  context: target.topicId,
                  searched: result.searched,
                  count: result.fetched,
                  eligible: result.eligible,
                  refused: result.refused,
                  ...(result.stopped === undefined ? {} : { reasonCode: result.stopped }),
                });
            } catch (error) {
              logEvent('content.pages_found', { outcome: 'failed', context: target.topicId, error });
            }
            try {
              return { freshPages: await countFreshPages(db, target.topicId) };
            } catch (error) {
              logEvent('content.pages_found', { outcome: 'failed', context: target.topicId, error });
              return { freshPages: 0 };
            }
          },
        }),
    propose: async (request, signal) => proposalOf(await propose({ ...request, dryRun: false }, signal)),
    enqueueProduction: async (recipe, take) => {
      await enqueueProduction(recipe, take);
    },
    now: () => new Date(),
    newId: uuidv7,
  });
  return [
    jobConsumer(scanGapsQueue, async () => {
      const result = await scan();
      if (
        result.kind === 'scanned' &&
        result.opened + result.closed + result.reopened + result.rebriefed + result.rejected + result.counted > 0
      )
        logEvent('supply.gaps_scanned', { outcome: 'scanned', count: result.opened });
      // The scan is where released supply is counted: a topic that now has enough becomes servable, in a release of its own (D-419).
      if (result.kind === 'scanned') {
        const shown = await showServableTopics(db);
        if (shown.kind === 'appended')
          logEvent('content.catalogue_released', { outcome: 'servable', count: shown.summary.shown });
      }
    }),
    jobConsumer(briefGapQueue, async (_payload, delivery) => {
      const result = await brief(delivery.signal);
      if (result.kind === 'busy') logEvent('supply.gaps_briefed', { outcome: 'busy', count: 0 });
      else if (result.kind === 'done') {
        // Shallow planets left unbriefed for want of a fresh page are counted, so a quiet pass is explained (D-458).
        if (result.noFreshPages > 0)
          logEvent('supply.gaps_briefed', { outcome: 'no_fresh_pages', count: result.noFreshPages });
        if (result.proposed + result.commissioned + result.waiting > 0)
          logEvent('supply.gaps_briefed', { outcome: result.paused ? 'paused' : 'done', count: result.proposed });
      }
    }),
  ];
}
