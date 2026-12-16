/**
 * Typing in direct conversations (D-507) over real PostgreSQL: a mutual switch, on by default, and a live signal that only
 * the other person gets and nothing stores. Evidence label: fixture people, the real Social adapters, a real LISTEN
 * connection, no HTTP, no provider and no model call.
 */
import { randomUUID } from 'node:crypto';
import { sql, type Kysely } from 'kysely';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { DirectConversationRef } from '@knowscroll/contracts';
import { eraseCurrentAccount, personalStores } from '@knowscroll/backend/erasure-registry';
import { createBoss } from '@knowscroll/backend/infrastructure/jobs';
import { loadMigrations } from '@knowscroll/migrations';
import {
  createDatabase,
  makeWithPersonalScope,
  migrateToLatest,
  type Database,
} from '@knowscroll/backend/infrastructure/postgres';
import { deleteAccountFor } from '@knowscroll/backend/modules/identity/nest-providers';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { databaseUrl, quoteIdentifier, withAdmin } from '../support/admin.js';
import { seedPerson } from '../support/fixtures.js';
import { befriend, friendCommand, pairRevision, seedFriend, talkCases, type Friend } from '../support/talk.js';
import { visitCases } from '../support/visit-world.js';

const direct = 'direct-conversation.v1' as const;
const socialErasure = personalStores.find((declaration) => declaration.module === 'social')!;

function unwrap<T>(result: { kind: 'ok'; value: T } | { kind: 'refused'; code: string }): T {
  if (result.kind !== 'ok') throw new Error(`refused: ${result.code}`);
  return result.value;
}

describe('typing in direct conversations (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let cases: ReturnType<typeof talkCases>;
  let settings: ReturnType<typeof visitCases>['visibility'];
  let listener: pg.Client;
  /** Every signal sent since the test began, as PostgreSQL carried it. */
  const signals: unknown[] = [];

  beforeAll(async () => {
    database = await createTestDatabase<Database>('social_typing');
    cases = talkCases(database.db);
    settings = visitCases(database.db).visibility;
    listener = new pg.Client({ connectionString: database.settings.url });
    await listener.connect();
    listener.on('notification', (message) => signals.push(JSON.parse(message.payload ?? 'null')));
    await listener.query('listen ks_friend_typing');
  });
  beforeEach(() => {
    signals.length = 0;
  });
  afterAll(async () => {
    await listener.end();
    await database.drop();
  });

  const talk = () => cases.talk.conversations;
  const type = (actor: Friend, conversation: DirectConversationRef) =>
    cases.talk.tellTyping(actor.authority, conversation);
  /** Everything that was sent has arrived: a notice of our own comes after it on the same connection. */
  async function heard() {
    const mark = randomUUID();
    await sql`select pg_notify('ks_friend_typing', ${JSON.stringify({ mark })})`.execute(database.db);
    await expect.poll(() => signals.some((signal) => (signal as { mark?: string }).mark === mark)).toBe(true);
    return signals.filter((signal) => !('mark' in (signal as object)));
  }

  /** Two friends with a conversation between them and one message in it. */
  async function pair() {
    const a = await seedFriend(database.db, cases.friends);
    const b = await seedFriend(database.db, cases.friends);
    await befriend(cases.friends, a, b);
    const startFor = async (actor: Friend, peer: Friend) =>
      unwrap(
        await talk().start(actor.authority, {
          version: direct,
          commandId: randomUUID(),
          peerPersonId: peer.person.personId,
          expectedPairRevision: await pairRevision(cases.friends, actor, peer),
        }),
      ).conversation;
    const aRef = await startFor(a, b);
    const bRef = await startFor(b, a);
    unwrap(
      await talk().send(a.authority, {
        version: direct,
        commandId: randomUUID(),
        conversation: aRef,
        body: { kind: 'text', text: 'hello' },
      }),
    );
    return { a, b, aRef, bRef };
  }
  async function setTyping(person: Friend, shared: boolean) {
    const own = unwrap(await settings.readOwnTyping(person.authority));
    return unwrap(
      await settings.setTyping(person.authority, {
        version: 'sharing.v1',
        commandId: randomUUID(),
        expectedTypingRevision: own.typingRevision,
        shared,
      }),
    );
  }

  describe('the switch', () => {
    it('is on by default, and a person who never touched it has no row', async () => {
      const person = await seedFriend(database.db, cases.friends);
      expect(unwrap(await settings.readOwnTyping(person.authority))).toMatchObject({ shared: true, typingRevision: 1 });
      const rows = await database.db
        .selectFrom('social.visibility_settings')
        .select('account_id')
        .where('account_id', '=', person.accountId)
        .execute();
      expect(rows).toEqual([]);
    });

    it('turns off and on with its own revision; a repeat and a replay change nothing, and a stale revision is refused', async () => {
      const person = await seedFriend(database.db, cases.friends);
      expect(await setTyping(person, false)).toMatchObject({
        operation: 'typing.set',
        baseTypingRevision: 1,
        acceptedTypingRevision: 2,
        replayed: false,
      });
      expect(await setTyping(person, false)).toMatchObject({ baseTypingRevision: 2, acceptedTypingRevision: 2 });
      const commandId = randomUUID();
      const body = { version: 'sharing.v1' as const, commandId, expectedTypingRevision: 2, shared: true };
      expect(unwrap(await settings.setTyping(person.authority, body))).toMatchObject({
        acceptedTypingRevision: 3,
        replayed: false,
      });
      await setTyping(person, false);
      expect(unwrap(await settings.setTyping(person.authority, body))).toMatchObject({
        acceptedTypingRevision: 3,
        replayed: true,
      });
      expect(await settings.setTyping(person.authority, { ...body, commandId: randomUUID() })).toEqual({
        kind: 'refused',
        code: 'stale_revision',
      });
    });

    it('and SEEN are two switches: neither moves the other', async () => {
      const person = await seedFriend(database.db, cases.friends);
      await setTyping(person, false);
      expect(unwrap(await settings.readOwnReadReceipts(person.authority))).toMatchObject({
        shared: true,
        readReceiptsRevision: 1,
      });
      unwrap(
        await settings.setReadReceipts(person.authority, {
          version: 'sharing.v1',
          commandId: randomUUID(),
          expectedReadReceiptsRevision: 1,
          shared: false,
        }),
      );
      expect(unwrap(await settings.readOwnTyping(person.authority))).toMatchObject({
        shared: false,
        typingRevision: 2,
      });
      await setTyping(person, true);
      expect(unwrap(await settings.readOwnReadReceipts(person.authority))).toMatchObject({ shared: false });
    });

    it('is in the person’s own export, in words', async () => {
      const { a, b } = await pair();
      await setTyping(a, false);
      const withScope = makeWithPersonalScope(database.db, { lockTimeoutMs: 10_000 });
      const exported = async (person: Friend) => {
        const outcome = await withScope(person.authority, (scope) =>
          socialErasure.export!.read(scope, {
            accountId: person.accountId,
            reach: (ids) => Promise.resolve(new Set(ids)),
          }),
        );
        if (outcome.kind !== 'entered') throw new Error('CI export');
        return (outcome.value as { sharing: { typingInDirectConversations: string } }).sharing;
      };
      expect((await exported(a)).typingInDirectConversations).toMatch(/^off:/);
      expect((await exported(b)).typingInDirectConversations).toMatch(/^on:/);
    });
  });

  describe('the signal', () => {
    it('goes to the other person’s universe with the conversation’s id, and to nobody else', async () => {
      const { a, b, aRef, bRef } = await pair();
      await type(a, aRef);
      expect(await heard()).toEqual([{ v: 1, universeId: b.universeId, conversationId: aRef.conversationId }]);
      signals.length = 0;
      await type(b, bRef);
      expect(await heard()).toEqual([{ v: 1, universeId: a.universeId, conversationId: aRef.conversationId }]);
    });

    it('is not sent while either person’s switch is off, and is again when both are on', async () => {
      const { a, b, aRef, bRef } = await pair();
      await setTyping(a, false);
      await type(a, aRef);
      await type(b, bRef);
      expect(await heard()).toEqual([]);
      await setTyping(a, true);
      await setTyping(b, false);
      await type(a, aRef);
      await type(b, bRef);
      expect(await heard()).toEqual([]);
      await setTyping(b, true);
      await type(a, aRef);
      expect(await heard()).toHaveLength(1);
    });

    it('does not depend on SEEN', async () => {
      const { a, aRef } = await pair();
      unwrap(
        await settings.setReadReceipts(a.authority, {
          version: 'sharing.v1',
          commandId: randomUUID(),
          expectedReadReceiptsRevision: 1,
          shared: false,
        }),
      );
      await type(a, aRef);
      expect(await heard()).toHaveLength(1);
    });

    it('is not sent for a stranger, or with somebody else’s or a stale reference', async () => {
      const { a, aRef, bRef } = await pair();
      const stranger = await seedFriend(database.db, cases.friends);
      await type(stranger, aRef);
      await type(a, bRef);
      await type(a, { ...aRef, membershipRevision: aRef.membershipRevision + 1 });
      await type(a, { ...aRef, conversationId: randomUUID() });
      expect(await heard()).toEqual([]);
    });

    it('is not sent once either blocked the other, the friendship ended, or somebody left', async () => {
      const blocked = await pair();
      expect((await friendCommand(cases.friends, blocked.b, blocked.a, 'block')).kind).toBe('ok');
      const ended = await pair();
      expect((await friendCommand(cases.friends, ended.a, ended.b, 'remove')).kind).toBe('ok');
      const left = await pair();
      unwrap(
        await talk().leave(left.b.authority, { version: direct, commandId: randomUUID(), conversation: left.bRef }),
      );
      for (const { a, b, aRef, bRef } of [blocked, ended, left]) {
        await type(a, aRef);
        await type(b, bRef);
      }
      expect(await heard()).toEqual([]);
    });

    it('is not sent once the other person’s account is gone', async () => {
      const { a, b, aRef } = await pair();
      const boss = createBoss(database.settings, 'producer', { onError: () => undefined, onWarning: () => undefined });
      await boss.start();
      try {
        const deleting = deleteAccountFor(database.db, boss, {
          eraseAccountData: eraseCurrentAccount,
          lockTimeoutMs: 5_000,
        });
        const receiptId = randomUUID();
        expect((await deleting.request(b.authority, { receiptId })).kind).toBe('accepted');
        expect(await deleting.process({ v: 1, deletionId: receiptId })).toBe('completed');
      } finally {
        await boss.stop({ graceful: false });
      }
      await type(a, aRef);
      expect(await heard()).toEqual([]);
    });

    it('stores nothing: no row anywhere in the schemas changes while somebody types', async () => {
      const { a, aRef } = await pair();
      /** Every table's count of inserted, updated and deleted rows, as this database has them after a flush. */
      const contents = async () => {
        const tables = await sql<{ schema: string; name: string }>`
          select table_schema as schema, table_name as name from information_schema.tables
          where table_type = 'BASE TABLE' and table_schema not in ('pg_catalog', 'information_schema', 'pgboss')
          order by 1, 2`.execute(database.db);
        const sums: Record<string, string> = {};
        for (const { schema, name } of tables.rows) {
          const { rows } = await sql<{ sum: string }>`
            select count(*)::text || ':' || coalesce(sum(hashtextextended(t::text, 0))::text, '') as sum
            from ${sql.table(`${schema}.${name}`)} t`.execute(database.db);
          sums[`${schema}.${name}`] = rows[0]!.sum;
        }
        return sums;
      };
      const before = await contents();
      await type(a, aRef);
      expect(await heard()).toHaveLength(1);
      expect(await contents()).toEqual(before);
    });
  });

  describe('migration 0154', () => {
    it('starts a person who had turned SEEN off with typing off, and everybody else with it on', async () => {
      const name = `ks_it_typing_${randomUUID().replaceAll('-', '')}`;
      await withAdmin((client) => client.query(`create database ${quoteIdentifier(name)} template template0`));
      const handle = createDatabase(
        { ...database.settings, url: databaseUrl(name) },
        { onIdleClientError: () => undefined },
      );
      try {
        const migrations = loadMigrations();
        const index = migrations.findIndex((migration) => migration.name === '0154_typing_switch');
        expect(index).toBeGreaterThan(0);
        expect((await migrateToLatest(handle.db, migrations.slice(0, index))).kind).toBe('migrated');
        const typed = handle.db as unknown as Kysely<Database>;
        const [hidden, shown] = [await seedPerson(typed), await seedPerson(typed)];
        await typed
          .insertInto('social.visibility_settings')
          .values([
            { account_id: hidden.accountId, share_read_state: false },
            { account_id: shown.accountId, share_read_state: true },
          ])
          .execute();
        expect((await migrateToLatest(handle.db, migrations.slice(0, index + 1))).kind).toBe('migrated');
        const rows = await typed
          .selectFrom('social.visibility_settings')
          .select(['account_id', 'share_typing', 'typing_revision'])
          .execute();
        const of = (accountId: string) => rows.find((row) => row.account_id === accountId);
        expect(of(hidden.accountId)).toMatchObject({ share_typing: false });
        expect(of(shown.accountId)).toMatchObject({ share_typing: true });
        expect(rows.map((row) => Number(row.typing_revision))).toEqual([1, 1]);
      } finally {
        await handle.close();
        await withAdmin((client) => client.query(`drop database ${quoteIdentifier(name)} with (force)`));
      }
      // Migrating a database from nothing is slow on a busy machine.
    }, 180_000);
  });
});
