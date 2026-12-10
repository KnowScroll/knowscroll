import { createHash, randomUUID } from 'node:crypto';
import { sql, type Kysely } from 'kysely';
import { ReelDocumentSchema } from '@knowscroll/contracts';
import {
  admitReelCoverage,
  coverageHeadPorts,
  makeAdmissionStore,
} from '@knowscroll/backend/modules/content/nest-providers';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';

/** One shot of a cutroom-v2 result: real times in seconds on the film and the fact ids it cites. */
export interface V2Shot {
  readonly start_s: number;
  readonly end_s: number;
  readonly facts: readonly string[];
}
export interface V2Fact {
  readonly id: string;
  readonly source?: string;
}
export interface TwinRef {
  readonly assetId: string;
  readonly revision: number;
  readonly unit: string;
}
export interface V2ReelOptions {
  readonly twin: TwinRef;
  readonly shots: readonly V2Shot[];
  /** The facts of the result. Default: one twin fact for every id a shot cites. */
  readonly facts?: readonly V2Fact[];
  readonly durationMs?: number;
  readonly recipe?: string;
  readonly research?: boolean;
  readonly fixture?: boolean;
  /** The Reel's explanation unit. Default: the twin's, or `cutroom-v2-research-<id>` for a research Reel (D-465). */
  readonly unit?: string;
}

const sha = (text: string) => createHash('sha256').update(text).digest('hex');

/** Replaces the claims of a twin Scroll's stored provenance (CI only: a corrected fixture state, never a migration). */
export async function setTwinClaims(
  db: Kysely<Database>,
  twin: TwinRef,
  claims: readonly { readonly claimId: string; readonly truthState: string }[],
) {
  await sql`update content.asset_provenance set provenance = jsonb_set(provenance, '{claims}', ${JSON.stringify(claims)}::jsonb)
    where asset_id = ${twin.assetId}::uuid and revision = ${twin.revision}`.execute(db);
}

/**
 * Inserts a Reel as cutroom-v2 would have made it, straight into the tables, with `reel-provenance.v2`
 * (the connector that publishes such Reels is a later slice, #906). Coverage is decided through `admitReelCoverage` unless
 * `admit` is false; the outcome says what it was. Labelled a CI fixture in its title only; the document's `fixture` flag
 * is `options.fixture`, so a Reel marked as test material can be shown to get no coverage.
 */
export async function insertCutroomV2Reel(
  db: Kysely<Database>,
  options: V2ReelOptions,
  recipe: Parameters<typeof admitReelCoverage>[2],
  admit = true,
) {
  const assetId = randomUUID();
  const durationMs = options.durationMs ?? 30_000;
  const digest = sha(assetId);
  const unit = options.unit ?? (options.research ? `cutroom-v2-research-${assetId}` : options.twin.unit);
  const cited: string[] = [...new Set(options.shots.flatMap((shot) => [...shot.facts]))];
  const facts: readonly V2Fact[] = options.facts ?? cited.map((id): V2Fact => ({ id }));
  const document = ReelDocumentSchema.parse({
    schemaVersion: 'reel-document.v1',
    assetId,
    revision: 1,
    title: '[CI] cutroom-v2 Reel',
    summary: 'CI fixture',
    language: 'en',
    truthLabel: 'generated',
    fixture: options.fixture ?? false,
    captions: 'burned_in',
    mediaKey: `sha256/${digest.slice(0, 2)}/${digest}.mp4`,
    durationMs,
    width: 1080,
    height: 1920,
  });
  const provenance = {
    schemaVersion: 'reel-provenance.v2',
    kind: 'cutroom_import',
    engine: 'cutroom-v2',
    contract: 'cutroom-v2.reel-result.v1',
    jobId: randomUUID(),
    requestId: `ks-ci-${randomUUID().replaceAll('-', '')}`,
    attemptId: randomUUID(),
    orderId: randomUUID(),
    recipe: options.recipe ?? 'ci-recipe',
    twin: { assetId: options.twin.assetId, assetRevision: options.twin.revision, explanationUnitId: options.twin.unit },
    research: options.research ?? false,
    suppliedFacts: options.research ? [] : cited.map((id) => ({ id, text: `Fact ${id}` })),
    result: {
      facts: facts.map((fact) => ({ id: fact.id, text: `Fact ${fact.id}`, source: fact.source ?? 'twin' })),
      shots: options.shots.map((shot, index) => ({
        n: index + 1,
        start_s: shot.start_s,
        end_s: shot.end_s,
        facts: shot.facts,
        lines: [{ who: 'narrator', text: 'Line.', start_s: shot.start_s, end_s: shot.end_s }],
      })),
      review: { summary: 'CI', scores: {} },
      credits: [],
      template: null,
      voice_model: null,
      selected_cut: 1,
      approved: true,
      cost_usd: 0,
    },
    mediaSha256: digest,
    probe: { durationMs, width: 1080, height: 1920, fps: 30 },
    witness: 'engine-attested, not independent',
    fixture: options.fixture ?? false,
  };
  const mediaId = randomUUID();
  await db
    .insertInto('content.media_objects')
    .values({
      id: mediaId,
      logical_key: document.mediaKey,
      backend: 'local',
      sha256: digest,
      size_bytes: 4096,
      mime: 'video/mp4',
      probe: JSON.stringify(provenance.probe),
    })
    .execute();
  await db
    .insertInto('content.assets')
    .values({ id: assetId, revision: 1, kind: 'reel', status: 'admitted' })
    .execute();
  await db
    .insertInto('content.asset_revisions')
    .values({
      asset_id: assetId,
      revision: 1,
      provenance_kind: 'cutroom_import',
      document_version: 'reel-document.v1',
      document: JSON.stringify(document),
      document_sha256: sha(JSON.stringify(document)),
      explanation_unit_id: unit,
      language: 'en',
      title: document.title,
      reading_facts: JSON.stringify({
        v: 2,
        measuresVersion: 'reel-duration.v1',
        totalWeight: 0,
        estimatedReadingMs: durationMs,
        blocks: [],
        nested: [],
        reelDurationMs: durationMs,
      }),
    })
    .execute();
  await db
    .insertInto('content.asset_provenance')
    .values({
      asset_id: assetId,
      revision: 1,
      provenance_version: 'reel-provenance.v2',
      provenance: JSON.stringify(provenance),
    })
    .execute();
  await db
    .insertInto('content.reel_imports')
    .values({
      run_id: randomUUID(),
      asset_id: assetId,
      asset_revision: 1,
      media_id: mediaId,
      script_name: 'cutroom-v2',
      fixture: options.fixture ?? false,
    })
    .execute();
  const outcome = admit
    ? await makeAdmissionStore(db).inAdmission((tx) =>
        admitReelCoverage(coverageHeadPorts, tx, recipe, { assetId, assetRevision: 1 }),
      )
    : undefined;
  return { assetId, revision: 1, unit, durationMs, outcome };
}
