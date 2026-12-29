import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { withdrawScroll } from '@knowscroll/backend/modules/content/nest-providers';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { openActive } from '../support/observations.js';
import { scrollUseCases } from '../support/scroll.js';
import { storeOldRow } from '../support/stored-old-row.js';
import { storeStory } from '../support/story.js';
import { befriend, seedFriend, talkCases } from '../support/talk.js';

const withdrawnBy = 'cli:ci-operator';

/** `content withdraw` (#1130): an operator takes any released Scroll down, whatever its format, and nothing people did with it goes. */
describe('the withdrawal of a released Scroll (labelled CI fixtures, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let cases: Awaited<ReturnType<typeof scrollUseCases>>;
  beforeAll(async () => {
    database = await createTestDatabase<Database>('withdraw_scroll');
    cases = await scrollUseCases(database);
  });
  afterAll(async () => {
    await cases?.close();
    await database?.drop();
  });

  const withdraw = (scroll: { readonly assetId: string; readonly revision: number }, dryRun = false) =>
    withdrawScroll(database.db, { assetId: scroll.assetId, revision: scroll.revision, withdrawnBy, dryRun });
  const statusOf = async (assetId: string) =>
    (
      await database.db
        .selectFrom('content.assets')
        .select('status')
        .where('id', '=', assetId)
        .executeTakeFirstOrThrow()
    ).status;
  const recorded = (assetId: string) =>
    database.db.selectFrom('content.release_withdrawals').selectAll().where('asset_id', '=', assetId).execute();
  /** Every row a person has with Scrolls: what they opened, kept and talk about. */
  const personal = async () =>
    (
      await sql<{ rows: unknown }>`select jsonb_build_object(
        'exposures', (select jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text) from experience.exposures r),
        'saved', (select jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text) from experience.saved_items r),
        'threads', (select jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text) from social.content_threads r),
        'messages', (select jsonb_agg(to_jsonb(r) order by to_jsonb(r)::text) from social.messages r)) as rows`.execute(
        database.db,
      )
    ).rows[0]!.rows;

  it('says what it would do, and changes nothing until it is told to', async () => {
    const old = await storeOldRow(database.db);
    expect(await withdraw(old, true)).toEqual({
      kind: 'would_withdraw',
      ...old,
      title: 'An old Scroll about the moon Orrin',
      format: 'scroll-document.v3',
    });
    expect(await statusOf(old.assetId)).toBe('admitted');
    expect(await recorded(old.assetId)).toEqual([]);
  });

  it('takes an old Scroll without a review down, and keeps who did it first', async () => {
    const old = await storeOldRow(database.db, { topicId: 'earth.tides' });
    expect(await withdraw(old)).toMatchObject({ kind: 'withdrawn', format: 'scroll-document.v3' });
    expect(await statusOf(old.assetId)).toBe('withdrawn');
    expect(await withdrawScroll(database.db, { ...old, withdrawnBy: 'cli:ci-second', dryRun: false })).toMatchObject({
      kind: 'already_withdrawn',
    });
    expect(await recorded(old.assetId)).toEqual([
      expect.objectContaining({ withdrawn_by: withdrawnBy, topic_id: 'earth.tides', approval: 'kept' }),
    ]);
  });

  it('leaves what people read, kept and said about it as it was', async () => {
    const story = await storeStory(database.db);
    const { friends, threads } = talkCases(database.db);
    const [reader, friend] = [await seedFriend(database.db, friends), await seedFriend(database.db, friends)];
    await befriend(friends, reader, friend);
    const target = { assetId: story.assetId, assetRevision: story.revision };
    const saved = await cases.applyEncounterAction(reader.authority, { commandId: randomUUID(), kind: 'save', target });
    expect(saved).toMatchObject({ kind: 'applied' });
    await openActive(cases, reader, story);
    const thread = await threads.create(reader.authority, {
      version: 'content-thread.v1',
      commandId: randomUUID(),
      root: target,
      friendPersonIds: [friend.person.personId],
    });
    expect(thread.kind).toBe('ok');
    const before = await personal();

    expect(await withdraw(story)).toMatchObject({ kind: 'withdrawn' });
    expect(await personal()).toEqual(before);
  });

  it('refuses a Scroll that waits for review, a revision that is not the served one and one that does not exist', async () => {
    const held = await storeStory(database.db, { held: true });
    expect(await withdraw(held)).toEqual({ kind: 'refused', reason: 'not_released' });
    const first = await storeStory(database.db);
    await storeStory(database.db, { replaces: first });
    expect(await withdraw(first)).toEqual({ kind: 'refused', reason: 'not_the_served_revision' });
    expect(await withdraw({ assetId: randomUUID(), revision: 1 })).toEqual({ kind: 'refused', reason: 'not_found' });
    expect(await statusOf(first.assetId)).toBe('admitted');
  });
});
