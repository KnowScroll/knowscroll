/** Labelled fixtures for content-thread tests: admitted Reels written straight to the content tables (a Scroll is `storeStory`). */
import { createHash, randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import type { FixturePerson } from './fixtures.js';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export interface SeededAsset {
  readonly assetId: string;
}

function reelDocument(assetId: string, revision: number, durationMs: number, title: string) {
  const digest = sha256(`${assetId}:${String(revision)}`);
  return {
    schemaVersion: 'reel-document.v1',
    assetId,
    revision,
    title,
    summary: `Summary of ${title}`,
    language: 'en',
    truthLabel: 'generated',
    fixture: true,
    captions: 'burned_in',
    mediaKey: `sha256/${digest.slice(0, 2)}/${digest}.mp4`,
    durationMs,
    width: 720,
    height: 1280,
  };
}

async function insertRevision(
  db: Kysely<Database>,
  assetId: string,
  revision: number,
  row: { document: unknown; documentVersion: string; documentSha256: string; title: string; unit: string },
) {
  await db
    .insertInto('content.asset_revisions')
    .values({
      asset_id: assetId,
      revision,
      provenance_kind: 'authored_editorial',
      document_version: row.documentVersion,
      document: JSON.stringify(row.document),
      document_sha256: row.documentSha256,
      explanation_unit_id: row.unit,
      language: 'en',
      title: row.title,
      reading_facts: '{}',
    })
    .execute();
  await db.updateTable('content.assets').set({ revision }).where('id', '=', assetId).execute();
}

/** An admitted Reel (CI fixture: a valid reel document, no media). */
export async function seedReel(
  db: Kysely<Database>,
  options: { readonly durationMs?: number; readonly title?: string; readonly unit?: string } = {},
): Promise<SeededAsset> {
  const assetId = randomUUID();
  await db
    .insertInto('content.assets')
    .values({ id: assetId, revision: 1, kind: 'reel', status: 'admitted' })
    .execute();
  await addReelRevision(db, assetId, 1, options);
  return { assetId };
}

export async function addReelRevision(
  db: Kysely<Database>,
  assetId: string,
  revision: number,
  options: { readonly durationMs?: number; readonly title?: string; readonly unit?: string } = {},
): Promise<void> {
  const title = options.title ?? 'Fixture Reel';
  const document = reelDocument(assetId, revision, options.durationMs ?? 30_000, title);
  await insertRevision(db, assetId, revision, {
    document,
    documentVersion: 'reel-document.v1',
    documentSha256: sha256(JSON.stringify(document)),
    title,
    unit: options.unit ?? `ci-reel-${assetId.slice(0, 8)}`,
  });
}

/** Declares a series of exact first revisions: parts in the order given. */
export async function declareSeries(
  db: Kysely<Database>,
  seriesId: string,
  units: readonly { readonly assetId: string; readonly assetRevision?: number }[],
  seriesRevision = 1,
): Promise<void> {
  for (const [index, unit] of units.entries())
    await db
      .insertInto('content.series_units')
      .values({
        series_id: seriesId,
        series_revision: seriesRevision,
        part: index + 1,
        asset_id: unit.assetId,
        asset_revision: unit.assetRevision ?? 1,
        authority_reference: 'ci-thread-fixture',
      })
      .execute();
}

/** The person opened and activated this asset: their own history, which the Visited marker reads. */
export async function activateFor(
  db: Kysely<Database>,
  person: FixturePerson,
  assetId: string,
  kind: 'reel' | 'scroll',
) {
  await db
    .insertInto('experience.exposures')
    .values({
      universe_id: person.universeId,
      id: randomUUID(),
      asset_id: assetId,
      asset_revision: 1,
      kind,
      origin: 'direct',
      capabilities: '{}',
      command_id: randomUUID(),
      privacy_epoch: 1,
      activated_at: new Date(),
    })
    .execute();
}
