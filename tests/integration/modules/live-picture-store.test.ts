import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  listLivePictures,
  makeReadLivePictures,
  putLivePicture,
  retireLivePicture,
} from '@knowscroll/backend/modules/content/nest-providers';
import { LIVE_PICTURE_KIT_VERSION } from '@knowscroll/scroll-model';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { seedDocumentV2, seedDocumentV3 } from '../support/scroll-v3.js';

const take = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../packages/scroll-model/fixtures/live-pictures/${name}.json`, import.meta.url),
      'utf8',
    ),
  ) as { code: string; title: string; controls: string };

/**
 * Live code pictures (#895, D-480) on a real PostgreSQL: a program is stored for one picture of a stored document v3 revision after the
 * store-time check, a picture has one ready program, retiring is kept as a record, and the reader's read gives the ready ones only.
 * The programs are two real ones a model wrote (scroll-model's labelled fixtures); nothing here runs a program.
 */
describe('storing live code pictures (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let v3: Awaited<ReturnType<typeof seedDocumentV3>>;
  const db = () => database.db;
  const seasons = take('seasons');
  const heart = take('heart');
  const at = (picture: string, program = seasons.code, extra: object = {}) => ({
    assetId: v3.assetId,
    revision: v3.revision,
    pictureId: picture,
    program,
    ...extra,
  });

  beforeAll(async () => {
    database = await createTestDatabase<Database>('live_pictures');
    v3 = await seedDocumentV3(db(), 'seasons-v3-ci');
  });
  afterAll(async () => {
    await database.drop();
  });

  it('keeps a real program for a picture of the revision, with its facts, and says which pen it was checked against', async () => {
    const stored = await putLivePicture(
      db(),
      at('orbit', seasons.code, {
        title: seasons.title,
        controls: seasons.controls,
        model: 'MiniMax-M3',
        judgeScore: 8.5,
      }),
    );
    expect(stored).toMatchObject({ kind: 'stored', replaced: undefined });
    const row = await db().selectFrom('content.live_pictures').selectAll().executeTakeFirstOrThrow();
    expect(row).toMatchObject({
      asset_id: v3.assetId,
      revision: 1,
      picture_id: 'orbit',
      program: seasons.code,
      kit_version: LIVE_PICTURE_KIT_VERSION,
      title: seasons.title,
      controls: seasons.controls,
      model: 'MiniMax-M3',
      judge_score: '8.5',
      status: 'ready',
      retired_at: null,
    });
  });

  it('serves the ready program of the exact revision, and nothing for another revision or another asset', async () => {
    const read = makeReadLivePictures(db());
    expect(await read({ assetId: v3.assetId, assetRevision: 1 })).toEqual([
      {
        pictureId: 'orbit',
        program: seasons.code,
        kitVersion: LIVE_PICTURE_KIT_VERSION,
        title: seasons.title,
        controls: seasons.controls,
      },
    ]);
    expect(await read({ assetId: v3.assetId, assetRevision: 2 })).toEqual([]);
    expect(await read({ assetId: randomUUID(), assetRevision: 1 })).toEqual([]);
  });

  it('refuses a program the check refuses, a missing revision, a revision that is not a document v3 and a picture it does not have', async () => {
    expect(await putLivePicture(db(), at('sky', "fetch('/v1/me'); kit.finish(300);"))).toEqual({
      kind: 'refused',
      reason: 'program_refused',
      reasons: ['uses fetch (line 1)'],
    });
    expect(await putLivePicture(db(), { ...at('sky'), assetId: randomUUID() })).toEqual({
      kind: 'refused',
      reason: 'revision_not_found',
    });
    expect(await putLivePicture(db(), { ...at('sky'), revision: 9 })).toEqual({
      kind: 'refused',
      reason: 'revision_not_found',
    });
    const v2 = await seedDocumentV2(db(), 'seasons-stage-ci');
    expect(await putLivePicture(db(), { ...at('sky'), assetId: v2.assetId })).toEqual({
      kind: 'refused',
      reason: 'not_document_v3',
    });
    expect(await putLivePicture(db(), at('no-such-picture'))).toEqual({ kind: 'refused', reason: 'no_such_picture' });
    // None of the refusals wrote a row.
    expect(await db().selectFrom('content.live_pictures').select('id').execute()).toHaveLength(1);
  });

  it('keeps one ready program a picture: a second put retires the first in one step and the read gives the new one', async () => {
    const before = await db()
      .selectFrom('content.live_pictures')
      .select('id')
      .where('status', '=', 'ready')
      .executeTakeFirstOrThrow();
    const second = await putLivePicture(db(), at('orbit', heart.code, { title: heart.title }));
    expect(second).toMatchObject({ kind: 'stored', replaced: before.id });
    const rows = await db()
      .selectFrom('content.live_pictures')
      .select(['id', 'status', 'retired_at'])
      .orderBy('created_at')
      .execute();
    expect(rows.map((row) => row.status)).toEqual(['retired', 'ready']);
    expect(rows[0]?.retired_at).not.toBeNull();
    expect(rows[1]?.retired_at).toBeNull();
    const served = await makeReadLivePictures(db())({ assetId: v3.assetId, assetRevision: 1 });
    expect(served).toHaveLength(1);
    expect(served[0]).toMatchObject({ pictureId: 'orbit', program: heart.code, title: heart.title });
    expect(served[0]).not.toHaveProperty('controls');
  });

  it('cannot hold two ready programs for a picture, whoever writes (the partial unique index)', async () => {
    await expect(
      db()
        .insertInto('content.live_pictures')
        .values({
          id: randomUUID(),
          asset_id: v3.assetId,
          revision: 1,
          picture_id: 'orbit',
          program: 'kit.finish(300);',
          kit_version: LIVE_PICTURE_KIT_VERSION,
        })
        .execute(),
    ).rejects.toThrow(/live_pictures_ready/u);
  });

  it('lists what is stored without the program, newest first, and of one asset when asked', async () => {
    const all = await listLivePictures(db(), {});
    expect(all.map((row) => row.status)).toEqual(['ready', 'retired']);
    expect(all[0]).toMatchObject({
      assetId: v3.assetId,
      revision: 1,
      pictureId: 'orbit',
      characters: heart.code.length,
    });
    expect(JSON.stringify(all)).not.toContain('kit.part');
    expect(await listLivePictures(db(), { assetId: randomUUID() })).toEqual([]);
    expect(await listLivePictures(db(), { assetId: v3.assetId })).toHaveLength(2);
  });

  it('retires a program so the picture is drawn as always, and says so when there was none', async () => {
    const target = { assetId: v3.assetId, revision: 1, pictureId: 'orbit' };
    expect(await retireLivePicture(db(), target)).toBe(true);
    expect(await makeReadLivePictures(db())({ assetId: v3.assetId, assetRevision: 1 })).toEqual([]);
    expect(await retireLivePicture(db(), target)).toBe(false);
    expect((await listLivePictures(db(), {})).map((row) => row.status)).toEqual(['retired', 'retired']);
    // A retired picture can be given a new program.
    expect(await putLivePicture(db(), at('orbit'))).toMatchObject({ kind: 'stored', replaced: undefined });
  });

  it('refuses a row the table does not allow: a program over 16 000 characters, a retired row without its time', async () => {
    const base = {
      id: randomUUID(),
      asset_id: v3.assetId,
      revision: 1,
      picture_id: 'sky',
      kit_version: LIVE_PICTURE_KIT_VERSION,
    };
    await expect(
      db()
        .insertInto('content.live_pictures')
        .values({ ...base, program: 'x'.repeat(16_001) })
        .execute(),
    ).rejects.toThrow(/live_pictures_program_check/u);
    await expect(
      db()
        .insertInto('content.live_pictures')
        .values({ ...base, program: 'kit.finish(300);', status: 'retired' })
        .execute(),
    ).rejects.toThrow(/live_pictures_retired_check/u);
  });
});
