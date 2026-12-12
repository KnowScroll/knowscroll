import { sql } from 'kysely';
import { transactionOf } from '../../../infrastructure/postgres/personal-scope.js';
import { MIN_ORDER_FACTS, twinFacts } from '../domain/cutroom-v2/request.js';
import { codeRecipes } from '../application/recipe-book.js';
import type { ReadReelForScroll } from '../public.js';
import { postgresCutroomV2World } from './cutroom-v2/world.js';
import { notUnderReview } from './review-gate-sql.js';

/** The library recipe that wrote a Scroll: a code recipe first, then a stored one that is not retired. */
async function recipeKeyOf(trx: ReturnType<typeof transactionOf>, assetId: string): Promise<string | undefined> {
  const code = codeRecipes().find((recipe) => recipe.assetId === assetId);
  if (code !== undefined) return code.key;
  const { rows } = await sql<{ key: string }>`select key from content.recipes
    where asset_id = ${assetId}::uuid and status <> 'retired' order by created_at, key limit 1`.execute(trx);
  return rows[0]?.key;
}

/**
 * Whether a Reel can be made of a Scroll, and the Reel the library already holds of it (see `ReadReelForScroll`). A Scroll can be made into a
 * Reel only when it is a served library Scroll with a recipe and a twin cutroom-v2 can read: admitted, the revision named not held or rejected
 * at the review gate (as every read of an exact revision applies it; the twin's current revision is held to it too), a
 * factual document v3 with at least as many documented or synthesised claims as an order needs (D-464). The Reel the library already
 * holds is the admitted, served Reel of the same explanation unit that is not a test fixture and has a length, the rule the library's own
 * Reel read keeps. Reads shared, immutable content in the caller's transaction: no person, no evidence, nothing recorded.
 */
export const readReelForScroll: ReadReelForScroll = async (scope, assetId, revision) => {
  const trx = transactionOf(scope);
  const none = (reason: 'not_a_scroll' | 'not_served' | 'no_recipe' | 'twin_missing' | 'too_few_facts') =>
    ({ recipeKey: null, releasedReel: null, reason }) as const;
  const { rows: found } = await sql<{ kind: string; status: string; released: boolean }>`select a.kind, a.status,
      ${notUnderReview('r.asset_id', 'r.revision')} as released
    from content.assets a
    join content.asset_revisions r on r.asset_id = a.id and r.revision = ${revision}
    where a.id = ${assetId}::uuid`.execute(trx);
  const asset = found[0];
  if (asset === undefined || asset.kind !== 'scroll') return none('not_a_scroll');
  if (asset.status !== 'admitted' || !asset.released) return none('not_served');
  const recipeKey = await recipeKeyOf(trx, assetId);
  if (recipeKey === undefined) return none('no_recipe');
  const world = postgresCutroomV2World(trx);
  const recipe = await world.recipeOf(recipeKey);
  const twin = await world.twinOf(assetId);
  if (recipe === undefined || twin === undefined || twin.explanationUnitId !== recipe.explanationUnitId)
    return none('twin_missing');
  if (twinFacts(twin.claims).length < MIN_ORDER_FACTS) return none('too_few_facts');
  const { rows: reels } = await sql<{ asset_id: string; revision: number }>`select a.id as asset_id, a.revision
    from content.assets a
    join content.asset_revisions r on r.asset_id = a.id and r.revision = a.revision
    where a.kind = 'reel' and a.status = 'admitted' and r.explanation_unit_id = ${recipe.explanationUnitId}
      and r.document_version = 'reel-document.v1'
      and coalesce((r.document ->> 'fixture')::boolean, false) = false
      and (r.document ->> 'durationMs') ~ '^[0-9]{4,7}$'
      and ${notUnderReview('r.asset_id', 'r.revision')}
    order by a.id limit 1`.execute(trx);
  const reel = reels[0];
  return {
    recipeKey,
    releasedReel: reel === undefined ? null : { assetId: reel.asset_id, revision: reel.revision },
  };
};
