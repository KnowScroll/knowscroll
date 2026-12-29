import { sql, type Kysely } from 'kysely';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { produceScrollJob } from '@knowscroll/backend/modules/content';
import { makeReviewGate } from '@knowscroll/backend/modules/content/nest-providers';
import { RECIPES } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import {
  SCROLL_PRODUCTION_V4_VERSION,
  type ScrollTopic,
} from '../../../packages/backend/src/modules/content/production/topics.js';
import type { fixtureStoryWorker } from './story-worker.js';

/**
 * Lets Create commission the recipes of the code until the undo is called. It commissions stored recipes only (D-138, D-412), and what tells the
 * two apart is that a stored one has a status. So the files that test Create's own mechanics (who starts a production, the caps, the waiting, the
 * retries) lend the recipes of the code one, and need no recipes of their own. Call it in the describe body and the undo in `afterAll`: a test
 * file has a process of its own.
 */
export function lendRecipesToCreate(): () => void {
  const undoAll = (Object.keys(RECIPES) as ScrollTopic[]).map((key) => lendRecipeToCreate(key));
  return () => undoAll.forEach((undo) => undo());
}

function lendRecipeToCreate(key: ScrollTopic): () => void {
  const recipe = RECIPES[key] as { status?: 'queued' };
  recipe.status = 'queued';
  return () => {
    delete recipe.status;
  };
}

/** Takes one lent recipe away from Create until the undo is called. */
export function takeRecipeBack(key: ScrollTopic): () => void {
  delete (RECIPES[key] as { status?: 'queued' }).status;
  return () => {
    lendRecipeToCreate(key);
  };
}

/** Runs the job that Create commissioned and, when it stored a story, has the operator release it, which is what lets the waiters be bound. */
export async function runCommissionedJob(
  db: Kysely<Database>,
  production: Pick<ReturnType<typeof fixtureStoryWorker>, 'run'>,
  recipe: ScrollTopic,
  take = 1,
): Promise<Awaited<ReturnType<ReturnType<typeof fixtureStoryWorker>['run']>>> {
  const outcome = await production.run(produceScrollJob(recipe, take), { signal: new AbortController().signal });
  const held = (
    await sql<{ asset_id: string; asset_revision: number }>`select run.asset_id, run.asset_revision
      from content.scroll_production_runs run
      join content.revision_reviews review on review.asset_id = run.asset_id and review.revision = run.asset_revision and review.state = 'held'
      where run.topic = ${recipe} and run.policy_version = ${SCROLL_PRODUCTION_V4_VERSION} and run.take = ${take}`.execute(
      db,
    )
  ).rows[0];
  if (held === undefined) return outcome;
  const released = await makeReviewGate(db).release({
    assetId: held.asset_id,
    revision: held.asset_revision,
    decidedBy: 'cli:ci-reviewer',
  });
  if (released.kind !== 'released') throw new Error(`CI release refused: ${released.kind}`);
  return outcome;
}
