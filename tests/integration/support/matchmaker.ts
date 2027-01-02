/** Matching over the test database: real use cases, real stores, the real Geography, Social and Rooms reads. No model, no queue consumer. */
import { randomUUID } from 'node:crypto';
import { sql, type Kysely } from 'kysely';
import { expect } from 'vitest';
import {
  fencePersonalRecording,
  makeWithPersonalScope,
  type Database,
} from '@knowscroll/backend/infrastructure/postgres';
import { accountAccessUseCases } from '@knowscroll/backend/modules/identity/nest-providers';
import {
  forceRoom,
  inviteUseCases,
  nightly,
  hasRoomsReader,
  nightlyMatch,
  optInUseCases,
  refreshInputs,
  settle,
  sweepInputs,
  writeRoom,
} from '@knowscroll/backend/modules/matchmaker/nest-providers';
import type { LifecycleRules, MatchOptions, MatchRules, WriteRoomJob } from '@knowscroll/backend/modules/matchmaker';
import {
  ownStandingReader,
  standingReaderFor,
  standingsReaderFor,
} from '@knowscroll/backend/modules/access/nest-providers';
import { noticeRecorder } from '@knowscroll/backend/modules/notices/nest-providers';
import { makeWriteEngineRoom } from '@knowscroll/backend/modules/rooms/nest-providers';
import { readEngineStanding, readNoticeSubjects } from '@knowscroll/backend/modules/rooms/nest-providers';
import {
  readBlockedAmong,
  readBlockersAmong,
  readFriendAccounts,
  readPublicPeople,
  tellInboxes,
} from '@knowscroll/backend/modules/social/nest-providers';
import type { PgBoss } from 'pg-boss';
import { catalogueOf } from './catalogue.js';
import { fixtureModel } from './fixture-model.js';
import type { FixtureScenario } from './fixture-model-port.js';
import { roomScope, type RoomWorld } from './rooms.js';
import { recordingPerson } from './recording-person.js';
import { seedFriend, type Friend, type Friends } from './talk.js';
import type { TestDatabase } from './database.js';
import { geographyReader, seedAuthoredGeography, type AuthoredSystem } from './visit-world.js';

export const MATCH_RULES: MatchRules = { minGroup: 4, maxGroup: 8, maxEngineRooms: 3 };
/** The design's numbers: open at two yeses, an invitation lasts three days, five rooms a night, a rested room is kept 60 days. */
export const LIFECYCLE_RULES: LifecycleRules = {
  ...MATCH_RULES,
  openAt: 2,
  inviteDays: 3,
  roomsPerNight: 5,
  restingDeleteDays: 60,
};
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
  const optIn = optInUseCases({
    withScope,
    fenceOwn: access.fenceOwnAccount,
    readPeople: readPublicPeople,
    readOwnStanding: ownStandingReader(standingReaderFor(db)),
    now,
  });
  const refresh = refreshInputs({
    withScope,
    fenceOwn: access.fenceOwnAccount,
    fenceRecording: fencePersonalRecording,
    readGeography,
    readEngineStanding,
    now,
  });
  const match = (rules: MatchRules = MATCH_RULES, poolLimit?: number, options?: MatchOptions) =>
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
      readHasRooms: hasRoomsReader(standingsReaderFor(db)),
      catalogue: catalogueOf(db),
      rules: () => rules,
      ...(poolLimit === undefined ? {} : { poolLimit }),
      now,
    })(options);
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
    /** An engine room on a topic with these members, written straight to its rows. */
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

/** A room the model wrote: every word passes `checkRoomDraft` for the people the tests make. */
export const roomDraft = (changes: Record<string, unknown> = {}) => ({
  name: 'Black Hole Hours',
  description: 'A quiet room for people who keep coming back to this idea.',
  look: {
    palette: { ground: 'midnight', accent: 'sun', ink: 'cream' },
    emblem: { frame: 'circle', glyph: 'ringed-planet' },
    motif: 'star-field',
    motion: 'twinkle',
    cast: { explainer: 'star', skeptic: 'hourglass' },
  },
  residents: [
    {
      role: 'explainer',
      name: 'Vega',
      voice: 'Explains plainly, one clear example at a time.',
      interests: ['Plain explanations', 'Where an idea comes from'],
      colour: 'mint',
    },
    {
      role: 'skeptic',
      name: 'Rook',
      voice: 'Pushes back politely when a claim goes too far.',
      interests: ['Strong claims'],
      colour: 'coral',
    },
  ],
  ...changes,
});
export const writer = (draft: unknown = roomDraft()): FixtureScenario => ({
  kind: 'success',
  text: JSON.stringify(draft),
});

/** The matchmaker's whole life of an engine room over the test database: the nightly pass, the writer, the invitations, the settle. */
export function matchmakerRoomsWorld(
  database: TestDatabase<Database>,
  world: RoomWorld,
  options: { readonly rules?: Partial<LifecycleRules>; readonly lockTimeoutMs?: number } = {},
) {
  const db: Kysely<Database> = database.db;
  const clock = world.clock;
  const lockTimeoutMs = options.lockTimeoutMs ?? 10_000;
  const access = accountAccessUseCases({ db, lockTimeoutMs });
  const withScope = makeWithPersonalScope(db, { lockTimeoutMs });
  const now = () => clock.now;
  const rules: LifecycleRules = { ...LIFECYCLE_RULES, ...options.rules };
  const notices = noticeRecorder({
    withScope,
    fenceOwn: access.fenceOwnAccount,
    readSubjects: readNoticeSubjects,
    readPeople: readPublicPeople,
    readBlocked: readBlockedAmong,
    tellInboxes,
    now,
  });
  const deps = {
    db,
    withScope,
    fenceOwn: access.fenceOwnAccount,
    fenceRecording: fencePersonalRecording,
    readPeople: readPublicPeople,
    readFriends: readFriendAccounts,
    readBlocked: readBlockedAmong,
    readBlockers: readBlockersAmong,
    readEngineStanding,
    readHasRooms: hasRoomsReader(standingsReaderFor(db)),
    notices,
    lifecycle: world.lifecycle,
    rules: () => rules,
    now,
  };
  const catalogue = catalogueOf(db);
  const invites = inviteUseCases({
    db,
    withScope,
    fenceOwn: access.fenceOwnAccount,
    readPeople: readPublicPeople,
    rooms: world.engine,
    catalogue,
    // The test world's own queue, which also records what the use cases queue.
    enqueue: (scope, queue, payload, enqueueOptions) => world.enqueue(scope, queue, payload, enqueueOptions),
    openAt: rules.openAt,
    maxEngineRooms: rules.maxEngineRooms,
    declineCooldownDays: 30,
    readBlocked: readBlockedAmong,
    readBlockers: readBlockersAmong,
    readEngineStanding,
    now,
  });
  const boss = world.boss;
  /** The scripted writer's calls, so a test can say how many were paid for. */
  const calls: string[] = [];
  /** What the writer's requests said, system and user: for a test of what the model is told. */
  const prompts: string[] = [];
  const written = (script: () => FixtureScenario = () => writer()) => {
    const model = fixtureModel(
      (_sequence, call) => {
        calls.push('write');
        prompts.push(`${call.request.system}\n${call.request.user}`);
        return script();
      },
      { label: 'room-writer' },
    );
    const { harness, withScope: withRoomScope } = roomScope(db, model);
    return writeRoom({
      ...deps,
      catalogue,
      writeRoom: makeWriteEngineRoom({ harness, withRoomScope, generation: 1 }),
    });
  };
  const matchOf = nightlyMatch({
    db,
    withScope,
    fenceOwn: access.fenceOwnAccount,
    fenceRecording: fencePersonalRecording,
    readPeople: readPublicPeople,
    readFriends: readFriendAccounts,
    readBlocked: readBlockedAmong,
    readBlockers: readBlockersAmong,
    readEngineStanding,
    readHasRooms: hasRoomsReader(standingsReaderFor(db)),
    catalogue,
    rules: () => rules,
    now,
  });
  const nightlyPass = (writing = true) => nightly({ db, boss, match: matchOf, writing, rules: () => rules, now })();
  return {
    rules,
    invites,
    calls,
    prompts,
    nightly: nightlyPass,
    match: matchOf,
    written,
    settle: (lifecycle = deps.lifecycle) => settle({ ...deps, lifecycle, rooms: world.engine })(),
    force: (writing = true) => forceRoom({ db, boss, writing, match: matchOf }),
    /** The jobs the nightly pass queued, oldest first. */
    async queued(): Promise<WriteRoomJob[]> {
      const rows = await sql<{ data: WriteRoomJob }>`
        select data from pgboss.job where name = 'matchmaker.write-room' order by created_on, id`.execute(db);
      return rows.rows.map((row) => row.data);
    },
  };
}
