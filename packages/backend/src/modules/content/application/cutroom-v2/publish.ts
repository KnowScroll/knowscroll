import { ReelProvenanceV2Schema, type ReelProvenanceV2 } from '../../domain/cutroom-v2/provenance.js';
import { findingsOf } from './evaluate.js';
import type { AttemptRecord, CutroomV2Ports, OrderRecord, PublishResult } from './ports.js';

/** The record cutroom-v2's result becomes (`reel-provenance.v2`, design section 4). */
export function provenanceOf(order: OrderRecord, attempt: AttemptRecord): ReelProvenanceV2 | undefined {
  const { result, media } = attempt;
  if (result === null || media === null || attempt.jobId === null) return undefined;
  const parsed = ReelProvenanceV2Schema.safeParse({
    schemaVersion: 'reel-provenance.v2',
    kind: 'cutroom_import',
    engine: 'cutroom-v2',
    contract: result.contract,
    jobId: attempt.jobId,
    requestId: attempt.requestId,
    attemptId: attempt.id,
    orderId: order.id,
    recipe: order.recipeKey,
    twin:
      order.twin === null
        ? null
        : {
            assetId: order.twin.assetId,
            assetRevision: order.twin.revision,
            explanationUnitId: order.explanationUnitId,
          },
    research: order.research,
    suppliedFacts: order.facts,
    result: {
      facts: result.facts,
      shots: result.shots,
      review: result.review,
      credits: result.credits,
      template: result.template,
      voice_model: result.voice_model,
      selected_cut: result.selected_cut,
      approved: result.approved,
      cost_usd: result.cost_usd,
    },
    mediaSha256: media.sha256,
    probe: media.probe,
    witness: 'engine-attested, not independent',
    fixture: attempt.fixture,
    ...(attempt.fixture
      ? { testMaterial: { source: 'cutroom-v2 var/runs', run: attempt.jobId, cut: result.selected_cut } }
      : {}),
  });
  return parsed.success ? parsed.data : undefined;
}

export type PublishOutcome =
  | Extract<PublishResult, { kind: 'published' }>
  /** Not now (the twin changed, the recipe is missing): the attempt keeps its copy and a later command tries again. */
  | { readonly kind: 'held'; readonly code: string }
  | { readonly kind: 'refused'; readonly code: string };

/**
 * Admits the imported cut as a Reel (D-466: only an approved cut; a test cut is a fixture, D-467). One short transaction in the
 * publisher: the Reel is revision 1 of a new asset in its explanation unit, or revision n+1 of the unit's Reel when one exists (D-470).
 * The same attempt publishes once. Nothing is awaited and no file is touched inside the transaction.
 *
 * Authority: an operator in dev, stage, ci or local. Failure: a code on the attempt (`publish_code`); a hold is retried by running
 * the command again, a refusal is final. Nothing is ever deleted.
 */
export async function publishAttempt(ports: CutroomV2Ports, attemptId: string): Promise<PublishOutcome> {
  const attempt = await ports.ledger.readAttempt(attemptId);
  if (attempt === undefined) return { kind: 'refused', code: 'no_attempt' };
  if (attempt.asset !== null)
    return { kind: 'published', assetId: attempt.asset.assetId, revision: attempt.asset.revision, created: false };
  const order = await ports.ledger.readOrder(attempt.orderId);
  if (order === undefined || attempt.result === null || attempt.media === null)
    return { kind: 'refused', code: 'not_imported' };
  const findings = findingsOf(order, attempt, ports.publishUnapproved);
  if (findings.length > 0) {
    await ports.ledger.recordPublishCode(attempt.id, findings[0]!);
    return { kind: 'refused', code: findings[0]! };
  }
  const provenance = provenanceOf(order, attempt);
  if (provenance === undefined) {
    await ports.ledger.recordPublishCode(attempt.id, 'provenance_invalid');
    return { kind: 'refused', code: 'provenance_invalid' };
  }
  const needsRecipe = !order.research && !attempt.fixture;
  const recipe = needsRecipe || order.twin !== null ? await ports.worldFacts.recipeOf(order.recipeKey) : undefined;
  if (needsRecipe && recipe === undefined) {
    await ports.ledger.recordPublishCode(attempt.id, 'recipe_unknown');
    return { kind: 'held', code: 'recipe_unknown' };
  }
  const published = await ports.publisher.publish({
    attemptId: attempt.id,
    order,
    attempt,
    result: attempt.result,
    media: attempt.media,
    provenance,
    recipe,
  });
  if (published.kind !== 'published') await ports.ledger.recordPublishCode(attempt.id, published.code);
  return published;
}
