import { createHash, randomUUID } from 'node:crypto';
import { sql, type Kysely, type Transaction } from 'kysely';
import { ReelDocumentSchema } from '@knowscroll/contracts';
import type { Database } from '../../../../infrastructure/postgres/database.js';
import { withTransaction } from '../../../../infrastructure/postgres/personal-scope.js';
import { reelSummaryOf } from '../../domain/cutroom-v2/document.js';
import { validateTopics } from '../../domain/discovery.js';
import type { CutroomV2Publisher, PublishReel, PublishResult } from '../../application/cutroom-v2/ports.js';
import { admitReelCoverage } from '../../application/admit-reel-coverage.js';
import { coverageHeadPorts } from '../coverage-store.js';
import { notUnderReview } from '../review-gate-sql.js';
import { inAdmissionTransaction } from '../postgres-store.js';

const ATTRIBUTION_VERSION = 'reel-twin-taxonomy.v1';
/** A test cut with no Scroll has no planet: it is attributed to none. */
const NO_TOPIC = 'test-cut';
const TEST_CUT_LABEL = '[Test cut] ';
const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

/** The reading facts a Reel carries: its duration, no blocks (same shape as every other Reel). */
const readingFactsOf = (durationMs: number) => ({
  v: 2,
  measuresVersion: 'reel-duration.v1',
  totalWeight: 0,
  estimatedReadingMs: durationMs,
  blocks: [],
  nested: [],
  reelDurationMs: durationMs,
});

/** The twin is still the Scroll's current revision at the revision the order froze, released, and a factual document v3. */
async function twinStillCurrent(trx: Transaction<Database>, twin: { assetId: string; revision: number }, unit: string) {
  const { rows } = await sql`select 1 from content.assets a
    join content.asset_revisions r on r.asset_id = a.id and r.revision = a.revision
    join content.asset_provenance p on p.asset_id = r.asset_id and p.revision = r.revision
    where a.id = ${twin.assetId}::uuid and a.kind = 'scroll' and a.status = 'admitted' and a.revision = ${twin.revision}
      and r.explanation_unit_id = ${unit} and r.document_version = 'scroll-document.v3'
      and p.provenance_version = 'scroll-provenance.v3' and r.document->'framing'->>'kind' = 'factual'
      and ${notUnderReview('r.asset_id', 'r.revision')}`.execute(trx);
  return rows.length === 1;
}

/** The Reel of this explanation unit, when there is one: a unit has one Reel, and a later approved cut is its next revision (D-470). */
async function reelOfUnit(trx: Transaction<Database>, unit: string) {
  const { rows } = await sql<{ id: string; revision: number }>`select a.id, a.revision from content.assets a
    join content.asset_revisions r on r.asset_id = a.id and r.revision = a.revision
    where a.kind = 'reel' and a.status = 'admitted' and r.explanation_unit_id = ${unit} order by a.id limit 1`.execute(
    trx,
  );
  return rows[0];
}

async function insertRevision(trx: Transaction<Database>, reel: PublishReel, assetId: string, revision: number) {
  const { order, attempt, result, media } = reel;
  const title = `${attempt.fixture ? TEST_CUT_LABEL : ''}${result.title}`.slice(0, 240);
  const document = ReelDocumentSchema.parse({
    schemaVersion: 'reel-document.v1',
    assetId,
    revision,
    title,
    summary: reelSummaryOf(result.answer, result.credits),
    language: 'en',
    truthLabel: 'generated',
    fixture: attempt.fixture,
    captions: 'burned_in',
    mediaKey: media.key,
    durationMs: media.probe.durationMs,
    width: media.probe.width,
    height: media.probe.height,
  });
  if (revision === 1)
    await trx
      .insertInto('content.assets')
      .values({ id: assetId, revision, kind: 'reel', status: 'admitted' })
      .execute();
  else await trx.updateTable('content.assets').set({ revision }).where('id', '=', assetId).execute();
  await trx
    .insertInto('content.asset_revisions')
    .values({
      asset_id: assetId,
      revision,
      provenance_kind: 'cutroom_import',
      document_version: 'reel-document.v1',
      document: JSON.stringify(document),
      document_sha256: sha256(JSON.stringify(document)),
      explanation_unit_id: order.explanationUnitId,
      language: 'en',
      title,
      reading_facts: JSON.stringify(readingFactsOf(media.probe.durationMs)),
    })
    .execute();
  await trx
    .insertInto('content.asset_provenance')
    .values({
      asset_id: assetId,
      revision,
      provenance_version: 'reel-provenance.v2',
      provenance: JSON.stringify(reel.provenance),
    })
    .execute();
  // The attempt's id is the import's key: the same attempt publishes once.
  await sql`insert into content.reel_imports (run_id, asset_id, asset_revision, media_id, script_name, fixture)
    values (${attempt.id}::uuid, ${assetId}::uuid, ${revision}, ${media.mediaId}::uuid, 'cutroom-v2', ${attempt.fixture})`.execute(
    trx,
  );
}

/** The twin's planet becomes the Reel's single primary topic, as it is for the Scroll. */
async function attributeTopic(trx: Transaction<Database>, topicId: string, assetId: string, revision: number) {
  validateTopics([{ topicId, role: 'primary', weight: 1 }]);
  await sql`select 1 from content.discovery_revisions where asset_id = ${assetId}::uuid and asset_revision = ${revision} for update`.execute(
    trx,
  );
  await sql`insert into content.encounter_topics (asset_id, asset_revision, topic_id, role, weight)
    values (${assetId}::uuid, ${revision}, ${topicId}, 'primary', 1) on conflict do nothing`.execute(trx);
  await sql`update content.discovery_revisions set facets = ${[topicId]}::text[], attribution_version = ${ATTRIBUTION_VERSION}
    where asset_id = ${assetId}::uuid and asset_revision = ${revision}`.execute(trx);
}

/**
 * Decides the Reel's coverage by code in this transaction (D-421, D-471). A research Reel (D-465) and a test cut (D-467) get none, and
 * the code says why; a cut whose claims cannot all be bound stays published, watchable and unmapped, and the code says why.
 */
async function coverageOf(
  trx: Transaction<Database>,
  reel: PublishReel,
  assetId: string,
  revision: number,
): Promise<string> {
  if (reel.attempt.fixture) return 'fixture';
  if (reel.order.research) return 'research_reel';
  const outcome = await inAdmissionTransaction(trx, (admission) =>
    admitReelCoverage(coverageHeadPorts, admission, reel.recipe!, { assetId, assetRevision: revision }),
  );
  return outcome.kind === 'admitted' ? 'admitted' : outcome.code;
}

/**
 * Admits an imported cut as a Reel of cutroom-v2 (`reel-provenance.v2`). One short transaction under the advisory locks of the
 * explanation unit and of the Reel: the media is already installed and nothing is awaited inside it. A unit has one Reel; the first
 * approved cut is its revision 1 and a later one revision n+1, moving `assets.revision` (D-470). The same attempt publishes once.
 * The twin must still be the Scroll's current, released revision or the cut is held (`twin_changed`); a research Reel rests on no twin
 * (D-465) and a test cut with no Scroll has none.
 */
export function postgresCutroomV2Publisher(db: Kysely<Database>): CutroomV2Publisher {
  return {
    async publish(reel): Promise<PublishResult> {
      const { attempt, order } = reel;
      try {
        return await withTransaction(db, 'content.reel-publication', async (trx) => {
          await sql`select pg_advisory_xact_lock(hashtextextended(${`content.cutroom-v2-unit:${order.explanationUnitId}`}, 0))`.execute(
            trx,
          );
          const earlier = await sql<{ asset_id: string; asset_revision: number }>`select asset_id, asset_revision
          from content.reel_imports where run_id = ${attempt.id}::uuid`.execute(trx);
          if (earlier.rows[0] !== undefined) {
            const { asset_id: assetId, asset_revision: revision } = earlier.rows[0];
            await sql`update content.cutroom_v2_attempts set asset_id = ${assetId}::uuid, asset_revision = ${revision},
            published_at = clock_timestamp(), publish_code = null where id = ${attempt.id}::uuid and published_at is null`.execute(
              trx,
            );
            return { kind: 'published', assetId, revision, created: false };
          }
          if (
            order.twin !== null &&
            !order.research &&
            !(await twinStillCurrent(trx, order.twin, order.explanationUnitId))
          )
            return { kind: 'held', code: 'twin_changed' };
          const existing = await reelOfUnit(trx, order.explanationUnitId);
          const assetId = existing?.id ?? randomUUID();
          if (existing !== undefined)
            await sql`select pg_advisory_xact_lock(hashtextextended(${`content.asset:${assetId}`}, 0))`.execute(trx);
          const revision = existing === undefined ? 1 : existing.revision + 1;
          await insertRevision(trx, reel, assetId, revision);
          if (order.topicId !== NO_TOPIC) await attributeTopic(trx, order.topicId, assetId, revision);
          const coverage = await coverageOf(trx, reel, assetId, revision);
          await sql`update content.cutroom_v2_attempts set asset_id = ${assetId}::uuid, asset_revision = ${revision},
          published_at = clock_timestamp(), coverage_code = ${coverage}, publish_code = null
          where id = ${attempt.id}::uuid and published_at is null`.execute(trx);
          return { kind: 'published', assetId, revision, created: true, coverage };
        });
      } catch (error) {
        // The result is part of the provenance, and jsonb writes numbers out in full, so a result that was small enough to keep can be
        // too large for the provenance row. That will never change: a final refusal, not a crash on every try.
        if ((error as { constraint?: string }).constraint === 'asset_provenance_check')
          return { kind: 'refused', code: 'result_too_large' };
        throw error;
      }
    },
  };
}
