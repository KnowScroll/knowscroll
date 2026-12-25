import { createHash, randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  sessionsStillValid,
  sessionStillValid,
} from '../../../packages/backend/src/modules/identity/adapters/postgres-store.js';
import {
  readRoomMembersAmong,
  readRoomMembership,
} from '../../../packages/backend/src/modules/rooms/adapters/membership-reads.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { seedPerson } from '../support/fixtures.js';

/**
 * The two reads behind every room hint: which of the listeners' sessions still hold, and which of their accounts are members
 * now. Each answers for all of them exactly what the one-person read answers for each, in one statement. Labelled CI
 * fixtures on real PostgreSQL.
 */
describe('the listeners of a room, asked about together (real PostgreSQL, labelled CI fixtures)', () => {
  let database: TestDatabase<Database>;
  let statements = 0;
  let counted: Kysely<Database>;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('rooms_listeners');
    counted = database.db.withPlugin({
      transformQuery: ({ node }) => {
        statements += 1;
        return node;
      },
      transformResult: ({ result }) => Promise.resolve(result),
    });
  });
  afterAll(async () => {
    await database.drop();
  });

  async function statementsOf<T>(read: () => Promise<T>) {
    statements = 0;
    const value = await read();
    return { value, statements };
  }

  async function seedRoom(status: 'open' | 'deleted' = 'open'): Promise<string> {
    const roomId = randomUUID();
    const now = new Date();
    await database.db
      .insertInto('rooms.rooms')
      .values({
        room_id: roomId,
        slug: `ci-room-${roomId.slice(0, 8)}`,
        name: 'Fixture room',
        description: 'A CI fixture room.',
        kind: 'engine',
        topic_kind: 'system',
        topic_id: 'machine-learning',
        made_for: 2,
        opened_at: now,
        created_at: now,
        status,
        deleted_at: status === 'deleted' ? now : null,
      })
      .execute();
    return roomId;
  }

  async function seedMember(roomId: string, ended?: 'left' | 'removed'): Promise<string> {
    const { accountId } = await seedPerson(database.db);
    await database.db
      .insertInto('rooms.members')
      .values({
        room_id: roomId,
        account_id: accountId,
        joined_at: new Date(),
        ended_at: ended ? new Date() : null,
        ended_by: ended ?? null,
      })
      .execute();
    return accountId;
  }

  async function seedSession(accountId: string, state: 'live' | 'revoked' | 'expired' = 'live') {
    const sessionId = randomUUID();
    const hour = 3_600_000;
    await database.db
      .insertInto('identity.sessions')
      .values({
        id: sessionId,
        account_id: accountId,
        token_hash: createHash('sha256').update(sessionId).digest('hex'),
        client: 'web',
        created_at: new Date(Date.now() - 2 * hour),
        expires_at: new Date(Date.now() + (state === 'expired' ? -hour : hour)),
        revoked_at: state === 'revoked' ? new Date() : null,
        revoked_reason: state === 'revoked' ? 'signed_out' : null,
      })
      .execute();
    return { sessionId, accountId };
  }

  it('finds the members one by one or together alike: not who left, was removed, never joined, or is in another or a deleted room', async () => {
    const [room, other, deleted] = [await seedRoom(), await seedRoom(), await seedRoom('deleted')];
    const members = [await seedMember(room), await seedMember(room)];
    const others = [
      await seedMember(room, 'left'),
      await seedMember(room, 'removed'),
      await seedMember(other),
      await seedMember(deleted),
      (await seedPerson(database.db)).accountId,
      randomUUID(),
    ];
    const everyone = [...members, ...others];
    expect(await readRoomMembersAmong(database.db)(everyone, room)).toEqual(new Set(members));
    expect(await readRoomMembersAmong(database.db)(everyone, deleted)).toEqual(new Set());
    for (const roomId of [room, other, deleted, randomUUID()]) {
      const together = await readRoomMembersAmong(database.db)(everyone, roomId);
      for (const accountId of everyone)
        expect(together.has(accountId)).toBe(await readRoomMembership(database.db)(accountId, roomId));
    }
  });

  it("never answers for one account with another account's membership of the same room", async () => {
    const room = await seedRoom();
    const [asked, notAsked] = [await seedMember(room), await seedMember(room)];
    const { accountId: stranger } = await seedPerson(database.db);
    expect(await readRoomMembership(database.db)(stranger, room)).toBe(false);
    expect(await readRoomMembersAmong(database.db)([asked, stranger], room)).toEqual(new Set([asked]));
    expect(await readRoomMembership(database.db)(notAsked, room)).toBe(true);
  });

  it('finds the sessions that hold one by one or together alike: not a revoked, expired or unknown one, or one of a closed account', async () => {
    const ann = await seedPerson(database.db);
    const suspended = await seedPerson(database.db);
    const leaving = await seedPerson(database.db);
    const live = [await seedSession(ann.accountId), await seedSession(ann.accountId)];
    const ended = [
      await seedSession(ann.accountId, 'revoked'),
      await seedSession(ann.accountId, 'expired'),
      await seedSession(suspended.accountId),
      await seedSession(leaving.accountId),
      { sessionId: randomUUID(), accountId: ann.accountId },
    ];
    await database.db
      .updateTable('identity.accounts')
      .set({ status: 'suspended' })
      .where('id', '=', suspended.accountId)
      .execute();
    await database.db
      .updateTable('identity.universes')
      .set({ status: 'deleting' })
      .where('id', '=', leaving.universeId)
      .execute();
    const sessions = [...live, ...ended];
    const together = await sessionsStillValid(
      database.db,
      sessions.map(({ sessionId }) => sessionId),
    );
    expect(together).toEqual(new Map(live.map(({ sessionId, accountId }) => [sessionId, accountId])));
    for (const session of sessions)
      expect(together.get(session.sessionId) === session.accountId).toBe(await sessionStillValid(database.db, session));
  });

  it.each([1, 10, 50])('takes one statement for each read with %i listeners', async (count) => {
    const roomId = await seedRoom();
    const sessions = await Promise.all(
      Array.from({ length: count }, async () => seedSession(await seedMember(roomId))),
    );
    const live = await statementsOf(() =>
      sessionsStillValid(
        counted,
        sessions.map(({ sessionId }) => sessionId),
      ),
    );
    const members = await statementsOf(() =>
      readRoomMembersAmong(counted)(
        sessions.map(({ accountId }) => accountId),
        roomId,
      ),
    );
    expect([live.value.size, live.statements]).toEqual([count, 1]);
    expect([members.value.size, members.statements]).toEqual([count, 1]);
  });
});
