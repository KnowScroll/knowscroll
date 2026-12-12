/** Matching over the test database: real use cases, real stores, the real Geography, Social and Rooms reads. No model, no queue consumer. */
import { randomUUID } from 'node:crypto';
import type { Kysely } from 'kysely';
import { expect } from 'vitest';
import {
  fencePersonalRecording,
  makeWithPersonalScope,
  type Database,
} from '@knowscroll/backend/infrastructure/postgres';
import { accountAccessUseCases } from '@knowscroll/backend/modules/identity/nest-providers';
import {
  nightlyMatch,
  optInUseCases,
  refreshInputs,
  sweepInputs,
} from '@knowscroll/backend/modules/matchmaker/nest-providers';
import type { MatchRules } from '@knowscroll/backend/modules/matchmaker';
import { readEngineStanding } from '@knowscroll/backend/modules/rooms/nest-providers';
import {
  readBlockedAmong,
  readBlockersAmong,
  readFriendAccounts,
  readPublicPeople,
} from '@knowscroll/backend/modules/social/nest-providers';
import type { PgBoss } from 'pg-boss';
import { catalogueOf } from './catalogue.js';
import { recordingPerson } from './recording-person.js';
import { seedFriend, type Friend, type Friends } from './talk.js';
import type { TestDatabase } from './database.js';
import { geographyReader, seedAuthoredGeography, type AuthoredSystem } from './visit-world.js';

export const MATCH_RULES: MatchRules = { minGroup: 4, maxGroup: 8, maxEngineRooms: 3 };
export const version = 'matchmaker.v1' as const;

/** Systems and planets in the shape the authored geography takes: `earth.seasons` is a planet of the `earth` system. */
export function systemsFor(planets: readonly string[], stars: readonly string[] = []): AuthoredSystem[] {
  const byId = new Map<string, string[]>();
  for (const star of stars) byId.set(star, byId.get(star) ?? []);
  for (const planet of planets) {
    const system = planet.slice(0, planet.indexOf('.'));
    byId.set(system, [...(byId.get(system) ?? []), planet]);
  }
  return [...byId].map(([conceptId, topics]) => ({
    conceptId,
    label: conceptId,
    planets: topics.map((topic) => ({ conceptId: topic, label: topic })),
  }));
}

export function matchmakerWorld(
  database: TestDatabase<Database>,
  friends: Friends,
  clock: { now: Date },
  boss?: PgBoss,
) {
  const db: Kysely<Database> = database.db;
  const access = accountAccessUseCases({ db, lockTimeoutMs: 10_000 });
  const withScope = makeWithPersonalScope(db, { lockTimeoutMs: 10_000 });
  const now = () => clock.now;
  const readGeography = geographyReader(db);
  const optIn = optInUseCases({ withScope, fenceOwn: access.fenceOwnAccount, readPeople: readPublicPeople, now });
  const refresh = refreshInputs({
    withScope,
    fenceOwn: access.fenceOwnAccount,
    fenceRecording: fencePersonalRecording,
    readGeography,
    now,
  });
  const match = (rules: MatchRules = MATCH_RULES) =>
    nightlyMatch({
      db,
      withScope,
      fenceOwn: access.fenceOwnAccount,
      fenceRecording: fencePersonalRecording,
      readPeople: readPublicPeople,
      readFriends: readFriendAccounts,
      readBlocked: readBlockedAmong,
      readBlockers: readBlockersAmong,
      readEngineStanding,
      catalogue: catalogueOf(db),
      rules: () => rules,
      now,
    })();
  return {
    optIn,
    refresh,
    match,
    sweep: () => {
      if (boss === undefined) throw new Error('A sweep needs a started pg-boss');
      return sweepInputs({ db, boss, now })();
    },
    /** A person with a claimed profile whose map holds the planets (and, for stars, the systems) named. */
    async reader(
      options: {
        readonly planets?: readonly string[];
        readonly stars?: readonly string[];
        readonly optedIn?: boolean;
        readonly refreshed?: boolean;
      } = {},
    ): Promise<Friend> {
      const person = await seedFriend(db, friends, { person: await recordingPerson(database) });
      await seedAuthoredGeography(db, person, systemsFor(options.planets ?? ['earth.seasons'], options.stars));
      if (options.optedIn !== false) {
        expect(await optIn.set(person.authority, { version, enabled: true })).toMatchObject({ kind: 'ok' });
        if (options.refreshed !== false)
          expect(await refresh({ v: 1, universeId: person.universeId, privacyEpoch: 1, recordingGeneration: 1 })).toBe(
            'refreshed',
          );
      }
      return person;
    },
    refreshJob: (person: Friend, recordingGeneration = 1) => ({
      v: 1,
      universeId: person.universeId,
      privacyEpoch: person.authority.privacyEpoch,
      recordingGeneration,
    }),
    /** An engine room on a topic with these members, written straight to its rows (Rooms makes no engine room before the matchmaker's next step). */
    async engineRoom(
      topic: { kind: 'planet' | 'system'; id: string },
      members: readonly { person: Friend; ended?: 'left' | 'removed' }[],
      status = 'open',
    ): Promise<string> {
      const roomId = randomUUID();
      await db
        .insertInto('rooms.rooms')
        .values({
          room_id: roomId,
          slug: `ci-engine-${roomId.slice(0, 8)}`,
          name: 'Engine room',
          description: 'A CI engine room.',
          kind: 'engine',
          topic_kind: topic.kind,
          topic_id: topic.id,
          maker_account_id: null,
          status,
          created_at: clock.now,
        })
        .execute();
      for (const member of members)
        await db
          .insertInto('rooms.members')
          .values({
            room_id: roomId,
            account_id: member.person.accountId,
            joined_at: clock.now,
            ...(member.ended === undefined ? {} : { ended_at: clock.now, ended_by: member.ended }),
          })
          .execute();
      return roomId;
    },
    async invite(person: Friend, roomId: string, options: { answer?: 'yes' | 'no'; lapsed?: boolean } = {}) {
      await db
        .insertInto('matchmaker.invites')
        .values({
          invite_id: randomUUID(),
          room_id: roomId,
          account_id: person.accountId,
          universe_id: person.universeId,
          sent_at: new Date(clock.now.getTime() - 4 * 86_400_000),
          expires_at: new Date(clock.now.getTime() + (options.lapsed === true ? -86_400_000 : 2 * 86_400_000)),
          ...(options.answer === undefined ? {} : { answer: options.answer, answered_at: clock.now }),
        })
        .execute();
    },
  };
}
