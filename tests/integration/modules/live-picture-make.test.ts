import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  listLivePictureCandidates,
  listLivePictures,
  putLivePicture,
  readLivePictureSource,
} from '@knowscroll/backend/modules/content/nest-providers';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { seedDocumentV2, seedDocumentV3 } from '../support/scroll-v3.js';

/**
 * Which pictures of the served Scrolls may get a live program, and the stored document the generator writes for (#895, D-480) on a real
 * PostgreSQL. The generator itself (model, Chrome, judge) is not run here: it is covered by its own tests with the ports faked.
 */
describe('live picture candidates and sources (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let seasons: Awaited<ReturnType<typeof seedDocumentV3>>;
  let fence: Awaited<ReturnType<typeof seedDocumentV3>>;
  let broadStreet: Awaited<ReturnType<typeof seedDocumentV3>>;
  const db = () => database.db;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('live_picture_make');
    seasons = await seedDocumentV3(db(), 'seasons-v3-ci'); // a mechanism: orbit (cycle), shown by 5 beats
    fence = await seedDocumentV3(db(), 'fence-v3-ci'); // an argument
    broadStreet = await seedDocumentV3(db(), 'broad-street-v3-ci'); // a story
    await seedDocumentV2(db(), 'seasons-stage-ci'); // a document v2
  });
  afterAll(async () => {
    await database.drop();
  });

  it('lists the picture the most beats show of each served mechanism Scroll, and no argument, story or older document', async () => {
    const found = await listLivePictureCandidates(db(), {});
    expect(found.unreadable).toBe(0);
    expect(found.candidates).toEqual([
      {
        assetId: seasons.assetId,
        revision: 1,
        pictureId: 'orbit',
        scrollTitle: seasons.document.title,
        pictureTitle: seasons.document.pictures.find((picture) => picture.id === 'orbit')?.title,
        kind: 'cycle',
        beats: 5,
        program: 'none',
      },
    ]);
    expect(found.candidates.map((candidate) => candidate.assetId)).not.toContain(fence.assetId);
    expect(found.candidates.map((candidate) => candidate.assetId)).not.toContain(broadStreet.assetId);
  });

  it('says whether a program is stored, and honours a limit', async () => {
    const stored = await putLivePicture(db(), {
      assetId: seasons.assetId,
      revision: 1,
      pictureId: 'orbit',
      program: 'kit.finish(300);',
    });
    expect(stored.kind).toBe('stored');
    expect((await listLivePictureCandidates(db(), {})).candidates[0]?.program).toBe('ready');
    expect((await listLivePictureCandidates(db(), { limit: 0 })).candidates).toEqual([]);
    expect((await listLivePictureCandidates(db(), { limit: 1 })).candidates).toHaveLength(1);
  });

  it('does not list a Scroll that is not admitted', async () => {
    await db().updateTable('content.assets').set({ status: 'held' }).where('id', '=', seasons.assetId).execute();
    expect((await listLivePictureCandidates(db(), {})).candidates).toEqual([]);
    await db().updateTable('content.assets').set({ status: 'admitted' }).where('id', '=', seasons.assetId).execute();
    expect((await listLivePictureCandidates(db(), {})).candidates).toHaveLength(1);
  });

  it('reads the stored document of the served revision, and refuses an older one, a missing one, a document v2 and a Scroll not admitted', async () => {
    const found = await readLivePictureSource(db(), { assetId: seasons.assetId, revision: 1 });
    expect(found.kind).toBe('found');
    if (found.kind === 'found') {
      expect(found.document.title).toBe(seasons.document.title);
      expect(found.document.shape).toBe('mechanism');
    }
    expect(await readLivePictureSource(db(), { assetId: seasons.assetId, revision: 7 })).toEqual({
      kind: 'refused',
      reason: 'revision_not_found',
    });
    expect(await readLivePictureSource(db(), { assetId: randomUUID(), revision: 1 })).toEqual({
      kind: 'refused',
      reason: 'revision_not_found',
    });
    const v2 = await seedDocumentV2(db(), 'scale-chart-blocks-ci');
    expect(await readLivePictureSource(db(), { assetId: v2.assetId, revision: 1 })).toEqual({
      kind: 'refused',
      reason: 'not_document_v3',
    });
    await db().updateTable('content.assets').set({ status: 'held' }).where('id', '=', seasons.assetId).execute();
    expect(await readLivePictureSource(db(), { assetId: seasons.assetId, revision: 1 })).toEqual({
      kind: 'refused',
      reason: 'not_served',
    });
    await db().updateTable('content.assets').set({ status: 'admitted' }).where('id', '=', seasons.assetId).execute();
  });

  it('treats a revision the asset no longer serves as not served, and lists the new revision instead', async () => {
    const second = await seedDocumentV3(db(), 'seasons-v3-ci', {
      assetId: seasons.assetId,
      revision: 2,
      unit: `ci-v3-${seasons.assetId.slice(0, 8)}`,
    });
    expect(second.revision).toBe(2);
    expect(await readLivePictureSource(db(), { assetId: seasons.assetId, revision: 1 })).toEqual({
      kind: 'refused',
      reason: 'not_served',
    });
    expect((await readLivePictureSource(db(), { assetId: seasons.assetId, revision: 2 })).kind).toBe('found');
    const found = await listLivePictureCandidates(db(), {});
    expect(found.candidates.map((candidate) => [candidate.assetId, candidate.revision, candidate.program])).toEqual([
      [seasons.assetId, 2, 'none'],
    ]);
    // The program stored for revision 1 is not the new revision's.
    expect((await listLivePictures(db(), { assetId: seasons.assetId })).map((row) => row.revision)).toEqual([1]);
  });
});
