/** Labelled fixtures for idea-room tests: the real use cases over the test database, no HTTP. */
import { ownStandingReader, standingReaderFor } from '@knowscroll/backend/modules/access/nest-providers';
import { randomUUID } from 'node:crypto';
import { ROOM_STARS_PER_DAY_DEFAULT, type MessageReactionKind } from '@knowscroll/contracts';
import { sql, type Kysely } from 'kysely';
import type { PgBoss } from 'pg-boss';
import { catalogueOf } from './catalogue.js';
import { createBoss, makeEnqueueJob, type EnqueueJob } from '@knowscroll/backend/infrastructure/jobs';
import type { RoomReelSettings } from '@knowscroll/backend/infrastructure/config';
import type { LogEvent } from '@knowscroll/backend/infrastructure/observability';
import {
  fencePersonalRecording,
  makeWithPersonalScope,
  makeWithProductionScope,
  type Database,
} from '@knowscroll/backend/infrastructure/postgres';
import {
  readContentSequence,
  readContentSequences,
  readLibraryReels,
  readReelForScroll,
  readShareableContent,
  resolveSnippetAnchor,
  validateSnippetAnchor,
} from '@knowscroll/backend/modules/content/nest-providers';
import { readVisitedAssets } from '@knowscroll/backend/modules/experience/nest-providers';
import {
  accountAccessUseCases,
  identityScopeOwnerProviders,
} from '@knowscroll/backend/modules/identity/nest-providers';
import type { CheckPersonalOwnerActive } from '@knowscroll/backend/modules/identity';
import { readNoticeSubjects, type ReadGround } from '@knowscroll/backend/modules/rooms/nest-providers';
import {
  castDueQueue,
  castPassQueue,
  contributeQueue,
  purgeRoomQueue,
  reelFeedQueue,
  sceneDueQueue,
  scenePassQueue,
  summariseQueue,
  type CastDueJob,
  type CastPassJob,
  type ContributeJob,
  type PurgeRoomJob,
  type ReelFeedJob,
  type SceneDueJob,
  type ScenePassJob,
  type SummariseJob,
} from '@knowscroll/backend/modules/rooms';
import {
  composeReelFeed,
  contributeAsInhabitant,
  decideCast,
  engineLifecycle,
  engineRooms,
  decideScene,
  deletedRoomsSweeper,
  engineOperator,
  roomPurger,
  roomUseCases,
  runCastPass,
  runScenePass,
  runSummarise,
  writeRoomCast,
} from '@knowscroll/backend/modules/rooms/nest-providers';
import { noticeRecorder, noticeUseCases } from '@knowscroll/backend/modules/notices/nest-providers';
import {
  readBlockedAmong,
  readBlockersAmong,
  readFriendAccounts,
  readPublicPeople,
  requestFriendshipIfAllowed,
  tellInboxes,
} from '@knowscroll/backend/modules/social/nest-providers';
import { makeCheckAssetAudience } from '../../../packages/backend/src/modules/content/adapters/made-to-order.js';
import type {
  ProductionReasoningHarness,
  ProposeOutcome,
  RecordingReasoningHarness,
  WithProductionScope,
} from '@knowscroll/backend/reasoning';
import {
  makeProductionReasoningHarness,
  postgresProductionHarnessPorts,
  type HarnessSettings,
  type ModelPort,
} from '@knowscroll/backend/reasoning/nest-providers';
import type { TestDatabase } from './database.js';
import { fixtureSettings, silent } from './fixture-model.js';
import { befriend, seedFriend, talkCases, type Friend } from './talk.js';
import { geographyReader } from './visit-world.js';

export type Rooms = ReturnType<typeof roomUseCases>;
export type EngineRoomsOfWorld = ReturnType<typeof engineRooms>;
export type EngineLifecycleOfWorld = ReturnType<typeof engineLifecycle>;

/** The resident of a test room that plays each role: `seedRoom` writes Vega the Explainer as `r1` and Rook the Skeptic as `r2`. */
export const RESIDENT = { explainer: 'r1', skeptic: 'r2' } as const;

/** Everything a rooms test needs over one database; `clock.now` can be moved to test the daily bound. */
export interface RoomWorld {
  readonly db: Kysely<Database>;
  readonly clock: { now: Date };
  readonly rooms: Rooms;
  /** The job port the use cases queue through, which also records what they queue: for the matchmaker's use cases over the same world. */
  readonly enqueue: EnqueueJob;
  /** What the matchmaker does to an engine room inside a person's own scope: its card, and letting people in. */
  readonly engine: EngineRoomsOfWorld;
  /** What the matchmaker and the operator do to an engine room's life, with no scope (no purge job is queued: the sweep finds a deleted room). */
  readonly lifecycle: EngineLifecycleOfWorld;
  /** The person's own in-app notices, as the API serves them. */
  readonly notices: ReturnType<typeof noticeUseCases>;
  readonly friends: ReturnType<typeof talkCases>['friends'];
  readonly threads: ReturnType<typeof talkCases>['threads'];
  /** The ask jobs the use cases queued, in order. */
  readonly queued: ContributeJob[];
  /** The checks of whether a resident answers, as queued (with when they were asked to run), in order. */
  readonly castChecks: { readonly job: CastDueJob; readonly startAfter: Date | undefined }[];
  /** The model calls of allowed unprompted turns, as queued, in order. */
  readonly castPasses: { readonly job: CastPassJob; readonly startAfter: Date | undefined }[];
  /** The looks at whether a scene or a welcome begins, as queued by a presence beat, in order. */
  readonly sceneLooks: { readonly job: SceneDueJob; readonly startAfter: Date | undefined }[];
  /** The planning calls and lines of scenes, as queued, in order. */
  readonly scenePasses: { readonly job: ScenePassJob; readonly startAfter: Date | undefined }[];
  /** The model calls that write a window's "while you were away", as queued, in order. */
  readonly summaries: SummariseJob[];
  /** The jobs that delete a deleted room's rows, as queued, in order. */
  readonly purges: PurgeRoomJob[];
  /** The turns of the Reel queue's feed that asks queued, in order. */
  readonly reelFeeds: ReelFeedJob[];
  /** The worker's feed of the Reel queue over a cutroom-v2 (a fake one in tests), at the world's clock. */
  reelFeed(
    engine: Parameters<typeof composeReelFeed>[0]['engine'],
    logEvent?: LogEvent,
  ): ReturnType<typeof composeReelFeed>;
  readonly boss: PgBoss;
  /** The worker's consumer over the recording-aware harness (a fixture model in tests). */
  contribute(harness: RecordingReasoningHarness): (job: ContributeJob, signal?: AbortSignal) => Promise<void>;
  /**
   * The worker's check of whether a resident answers a message (no model, no harness). A resident wakes only while a person is in
   * the room and speaks within what the room has earned, so unless a test says `unstaged`, the check finds the author of the message
   * in the room at the world's clock and the room with a day's person-hours to spend: what a test about something else is not about.
   */
  decide(options?: { readonly unstaged?: true }): (job: CastDueJob) => Promise<void>;
  /** The worker's look at whether a scene or a welcome begins (no model, no harness). */
  decideScene(): (job: SceneDueJob) => Promise<void>;
  /** The worker's planning call and lines of a scene or a welcome, over a rooms-scope harness. */
  scenePass(
    harness: ProductionReasoningHarness,
    withRoomScope: WithProductionScope,
  ): (job: ScenePassJob, signal?: AbortSignal) => Promise<void>;
  /** The worker's model call of an allowed unprompted turn, over a rooms-scope harness. */
  pass(
    harness: ProductionReasoningHarness,
    withRoomScope: WithProductionScope,
  ): (job: CastPassJob, signal?: AbortSignal) => Promise<void>;
  /** The worker's model call that writes a window's "while you were away", over a rooms-scope harness. */
  summarise(
    harness: ProductionReasoningHarness,
    withRoomScope: WithProductionScope,
  ): (job: SummariseJob, signal?: AbortSignal) => Promise<void>;
  /** The worker's consumer that deletes a deleted room's rows (no model, no personal scope). */
  purge(options?: { readonly batchSize?: number }): (job: PurgeRoomJob) => Promise<{ readonly removed: number }>;
  /** The worker's sweep that hands every deleted room still holding rows to a purge job; the jobs are written to the queue, not run. */
  sweepDeleted(): Promise<{ readonly handedOver: number }>;
  close(): Promise<void>;
}

/** The roles of a room's support check (D-301): one for a member's ask, one for a resident speaking on its own. */
const ASKED_CHECK_ROLE = 'rooms.inhabitant-support';
const AMBIENT_CHECK_ROLE = 'rooms.ambient-support';

/**
 * CI FIXTURE: the passages every room test is offered unless it brings its own (`RoomWorldOptions.ground`). One invented
 * passage, whatever the question is, so a test about a router cap or a keep-out choice has ground to stand on. It is not library
 * text. The real choice of passages is tested in rooms-answer-support.test.ts over admitted CI Scrolls.
 */
export const ciGround: ReadGround = () =>
  Promise.resolve([
    {
      handle: 'e1',
      assetId: '00000000-0000-4000-8000-000000000620',
      assetRevision: 1,
      blockId: 's1',
      text: 'CI fixture passage: serving a model batches requests together, which raises throughput but can add latency. A hundred requests a second is a CI figure.',
    },
  ]);

/** A reply that finds every sentence listed in the checker's request supported. The quote is a placeholder: nothing reads it. */
function everythingSupported<T>(context: {
  readonly items: readonly { readonly ref: string; readonly text: string }[];
}): ProposeOutcome<T> {
  const lines = context.items.find((item) => item.ref === 'support:sentences')?.text.split('\n') ?? [];
  const sentences = lines.map((line) => ({
    number: (JSON.parse(line) as { n: number }).n,
    verdict: 'supported',
    quote: 'fixture',
  }));
  return {
    kind: 'proposed',
    output: { sentences } as T,
    attemptId: randomUUID(),
    usage: { inputTokens: null, outputTokens: null, reasoningTokens: null, cachedTokens: null },
    repaired: false,
    reconciled: false,
  };
}

/**
 * CI FIXTURE: a recording harness whose support check finds every sentence supported, without a model, a run or a ledger row. The
 * writer's calls go through as they are. A room test that is about something other than the check (a cap, keep-out, a pause)
 * uses it, so what it counts and what it scripts stay what they were; the check itself is tested with the real one.
 */
function clearingRecording(harness: RecordingReasoningHarness): RecordingReasoningHarness {
  const fabricated = new Set<string>();
  return {
    ...harness,
    proposePersonal: (input, signal) => {
      if (input.role.id !== ASKED_CHECK_ROLE) return harness.proposePersonal(input, signal);
      fabricated.add(input.run.id);
      return Promise.resolve(everythingSupported(input.context));
    },
    closePersonalRun: (scope, run) =>
      fabricated.has(run.runId) ? Promise.resolve('closed' as const) : harness.closePersonalRun(scope, run),
  };
}

/** The same fixture for the room scope's harness: the checks of a resident speaking on its own. */
function clearingProduction(harness: ProductionReasoningHarness): ProductionReasoningHarness {
  const fabricated = new Set<string>();
  return {
    ...harness,
    proposeProduction: (input, signal) => {
      if (input.role.id !== AMBIENT_CHECK_ROLE) return harness.proposeProduction(input, signal);
      fabricated.add(input.run.id);
      return Promise.resolve(everythingSupported(input.context));
    },
    closeProductionRun: (scope, run) =>
      fabricated.has(run.runId) ? Promise.resolve('closed' as const) : harness.closeProductionRun(scope, run),
  };
}

export interface RoomWorldOptions {
  /**
   * The passages a resident may rest an answer on. Default: `ciGround`, one fixture passage for every question. A test of the
   * choice and the check brings the real reader over admitted CI Scrolls.
   */
  readonly ground?: ReadGround;
  /**
   * Run the real support check over the harness the test gives (a fixture model plays the checker). Default: a fixture that
   * finds every sentence supported, for tests that are about something else.
   */
  readonly realSupport?: boolean;
  /** Residents may speak unprompted (`KS_REASONING_ROOM_ENABLED`). Off by default, as in a world that has not turned them on. */
  readonly residentsEnabled?: boolean;
  /** What the residents may spend and when a scene may begin; the defaults are the design's: 0.34, 2, five minutes of quiet and a scene every fifteen. */
  readonly residentSettings?: {
    readonly allowance: { readonly perMessage: number; readonly perPersonHour: number };
    readonly scene: { readonly quietMs: number; readonly everyMs: number };
  };
  /** The most stars a room earns on one UTC day (`KS_ROOMS_STARS_PER_DAY`); the default is three. */
  readonly starsPerDay?: number;
  /** What a private room allows (`KS_ROOMS_PRIVATE_MAX_MEMBERS`, `KS_ROOMS_PRIVATE_PER_MAKER`); the defaults are twenty and five. */
  readonly privateRooms?: { readonly maxMembers: number; readonly perMaker: number };
  /** How many days a private room's invite link works (`KS_ROOMS_INVITE_LINK_DAYS`); the default is seven. */
  readonly inviteLinkDays?: number;
  /** Social's friend request, for a test of what a join does when it fails. Default: the real one. */
  readonly requestFriendship?: typeof requestFriendshipIfAllowed;
  /** Where the use cases log events, for a test that reads them. Default: nowhere. */
  readonly logEvent?: LogEvent;
  /** What "Make it a Reel" allows (`KS_ROOMS_REEL_*`). Default: the Reel maker off, the design's limits. */
  readonly reel?: RoomReelSettings;
}

export async function roomWorld(
  database: TestDatabase<Database>,
  clock: { now: Date } = { now: new Date('2026-10-24T08:00:00Z') },
  options: RoomWorldOptions = {},
): Promise<RoomWorld> {
  const boss = createBoss(database.settings, 'producer', { onError: () => undefined, onWarning: () => undefined });
  await boss.start();
  const forwarding = makeEnqueueJob(boss);
  const queued: ContributeJob[] = [];
  const castChecks: RoomWorld['castChecks'] = [];
  const castPasses: RoomWorld['castPasses'] = [];
  const sceneLooks: RoomWorld['sceneLooks'] = [];
  const scenePasses: RoomWorld['scenePasses'] = [];
  const summaries: SummariseJob[] = [];
  const purges: PurgeRoomJob[] = [];
  const reelFeeds: ReelFeedJob[] = [];
  const enqueue: EnqueueJob = async (scope, queue, payload, enqueueOptions) => {
    if (queue.name === contributeQueue.name) queued.push(payload as ContributeJob);
    if (queue.name === castDueQueue.name)
      castChecks.push({ job: payload as CastDueJob, startAfter: enqueueOptions?.startAfter });
    if (queue.name === castPassQueue.name)
      castPasses.push({ job: payload as CastPassJob, startAfter: enqueueOptions?.startAfter });
    if (queue.name === sceneDueQueue.name)
      sceneLooks.push({ job: payload as SceneDueJob, startAfter: enqueueOptions?.startAfter });
    if (queue.name === scenePassQueue.name)
      scenePasses.push({ job: payload as ScenePassJob, startAfter: enqueueOptions?.startAfter });
    if (queue.name === summariseQueue.name) summaries.push(payload as SummariseJob);
    if (queue.name === purgeRoomQueue.name) purges.push(payload as PurgeRoomJob);
    if (queue.name === reelFeedQueue.name) reelFeeds.push(payload as ReelFeedJob);
    // The queue refuses a start more than a day ahead of now: the same rule is held against the test clock, so a job queued too far
    // ahead still fails here. The test clock itself runs ahead of the real one and nothing consumes these jobs, so a start that is
    // valid by the test clock is forwarded as "now" to pass the real queue's check against the real time.
    const startAfter = enqueueOptions?.startAfter;
    if (startAfter !== undefined && startAfter.getTime() > clock.now.getTime() + 86_400_000)
      throw new Error('JOB_START_AFTER_INVALID');
    const forwarded =
      startAfter !== undefined && startAfter.getTime() > Date.now()
        ? { ...enqueueOptions, startAfter: new Date() }
        : enqueueOptions;
    await forwarding(scope, queue, payload, forwarded);
  };
  const access = accountAccessUseCases({ db: database.db, lockTimeoutMs: 10_000 });
  const withScope = makeWithPersonalScope(database.db, { lockTimeoutMs: 10_000 });
  const noticeDeps = {
    withScope,
    fenceOwn: access.fenceOwnAccount,
    readSubjects: readNoticeSubjects,
    readPeople: readPublicPeople,
    readBlocked: readBlockedAmong,
    tellInboxes,
    now: () => clock.now,
  };
  const deps = {
    catalogue: catalogueOf(database.db),
    withScope,
    fenceOwn: access.fenceOwnAccount,
    fencePair: access.fenceAccountPair,
    requestFriendship: options.requestFriendship ?? requestFriendshipIfAllowed,
    logEvent: options.logEvent ?? silent,
    fenceRecording: fencePersonalRecording,
    readPeople: readPublicPeople,
    readFriends: readFriendAccounts,
    readBlocked: readBlockedAmong,
    readBlockers: readBlockersAmong,
    notices: noticeRecorder(noticeDeps),
    readContent: readShareableContent,
    readReels: readLibraryReels,
    readOwnStanding: ownStandingReader(standingReaderFor(database.db)),
    readReelForScroll,
    ...(options.reel === undefined ? {} : { reel: options.reel }),
    readSequence: readContentSequence,
    readSequences: readContentSequences,
    readVisited: readVisitedAssets,
    validateSnippet: validateSnippetAnchor,
    resolveSnippet: resolveSnippetAnchor,
    readGeography: geographyReader(database.db),
    // No Scroll in these tests is made for a thread, so the audience of an order is nobody's.
    checkAudience: makeCheckAssetAudience(database.db, [() => Promise.resolve(new Set())]),
    now: () => clock.now,
    residentsEnabled: options.residentsEnabled ?? false,
    ...(options.residentSettings === undefined ? {} : { residentSettings: options.residentSettings }),
    starsPerDay: options.starsPerDay ?? ROOM_STARS_PER_DAY_DEFAULT,
    ...(options.privateRooms === undefined ? {} : { privateRooms: options.privateRooms }),
    ...(options.inviteLinkDays === undefined ? {} : { inviteLinkDays: options.inviteLinkDays }),
  };
  const ownerActive: CheckPersonalOwnerActive = identityScopeOwnerProviders()[0]!.useValue;
  const cases = talkCases(database.db, clock);
  return {
    db: database.db,
    clock,
    rooms: roomUseCases({ ...deps, enqueue }),
    enqueue,
    engine: engineRooms({
      enqueue,
      residentsEnabled: options.residentsEnabled ?? false,
      notices: deps.notices,
      readBlockers: readBlockersAmong,
    }),
    lifecycle: engineLifecycle({ db: database.db }),
    notices: noticeUseCases(noticeDeps),
    friends: cases.friends,
    threads: cases.threads,
    queued,
    castChecks,
    castPasses,
    sceneLooks,
    scenePasses,
    summaries,
    purges,
    reelFeeds,
    reelFeed: (engine, logEvent) =>
      composeReelFeed({
        db: database.db,
        engine,
        now: () => clock.now,
        ...(logEvent === undefined ? {} : { logEvent }),
      }),
    boss,
    purge(purgeOptions = {}) {
      return roomPurger({ db: database.db, ...purgeOptions });
    },
    // One sweeper for the world, as the worker has one: it goes on from where its last run stopped.
    sweepDeleted: deletedRoomsSweeper({ db: database.db, boss }),
    decide(decideOptions = {}) {
      const decision = decideCast({ ...deps, enqueue, ownerActive, residentsEnabled: true });
      return async (job) => {
        if (decideOptions.unstaged !== true) {
          const day = clock.now.toISOString().slice(0, 10);
          await sql`
            insert into rooms.room_presence (room_id, account_id, last_seen_at)
            select ${job.roomId}::uuid, message.author_account_id, ${clock.now}
            from rooms.messages message where message.message_id = ${job.causeMessageId}::uuid
              and message.author_account_id is not null
            on conflict (room_id, account_id) do update set last_seen_at = excluded.last_seen_at`.execute(database.db);
          await sql`
            insert into rooms.room_presence_time (room_id, day, present_ms) values (${job.roomId}::uuid, ${day}::date, 360000000)
            on conflict (room_id) do update set
              present_ms = case when rooms.room_presence_time.day = excluded.day
                then greatest(rooms.room_presence_time.present_ms, excluded.present_ms) else excluded.present_ms end,
              day = excluded.day`.execute(database.db);
        }
        await decision(job);
      };
    },
    decideScene() {
      const decision = decideScene({ ...deps, enqueue, ownerActive, residentsEnabled: true });
      return (job) => decision(job);
    },
    scenePass(harness, withRoomScope) {
      const consume = runScenePass({
        ...deps,
        enqueue,
        harness: options.realSupport === true ? harness : clearingProduction(harness),
        readGround: options.ground ?? ciGround,
        withRoomScope,
        ownerActive,
        model: 'fixture-model-v1',
        generation: 1,
        residentsEnabled: true,
      });
      return (job, signal = new AbortController().signal) => consume(job, signal);
    },
    pass(harness, withRoomScope) {
      const consume = runCastPass({
        ...deps,
        enqueue,
        harness: options.realSupport === true ? harness : clearingProduction(harness),
        readGround: options.ground ?? ciGround,
        withRoomScope,
        ownerActive,
        model: 'fixture-model-v1',
        generation: 1,
        residentsEnabled: true,
      });
      return (job, signal = new AbortController().signal) => consume(job, signal);
    },
    summarise(harness, withRoomScope) {
      const consume = runSummarise({
        ...deps,
        enqueue,
        harness,
        withRoomScope,
        ownerActive,
        model: 'fixture-model-v1',
        generation: 1,
        residentsEnabled: true,
      });
      return (job, signal = new AbortController().signal) => consume(job, signal);
    },
    contribute(harness) {
      const consume = contributeAsInhabitant({
        ...deps,
        harness: options.realSupport === true ? harness : clearingRecording(harness),
        readGround: options.ground ?? ciGround,
        ownerActive,
        model: 'fixture-model-v1',
      });
      return (job, signal = new AbortController().signal) => consume(job, signal);
    },
    close: () => boss.stop({ graceful: false }),
  };
}

const version = 'rooms.v1' as const;

/** What `seedRoom` may be told about the room it makes. */
export interface SeededRoom {
  readonly slug?: string;
  readonly name?: string;
  readonly description?: string;
  readonly guidelines?: string;
  readonly topic?: { readonly kind: 'system' | 'planet'; readonly id: string };
  /** The roles of the residents, in order (an Explainer is always one). Default: an Explainer and a Skeptic. */
  readonly roles?: readonly string[];
  /** Default `open`. A room is made `forming` or `resting` only for a test of those states. */
  readonly status?: 'open' | 'resting';
}

/**
 * One open engine room with a topic and a written cast (the operator's fixed faces, through `checkCast`: Vega the Explainer `r1` and
 * Rook the Skeptic `r2`), and no member, as the matchmaker leaves one before it admits anybody. It is written straight to the room's
 * rows, as `matchmaker force` would leave it, because the matchmaker's room writer needs a model. Returns its ID.
 */
export async function seedRoom(
  world: RoomWorld,
  overrides: SeededRoom = {},
): Promise<{ readonly roomId: string; readonly slug: string }> {
  const roomId = randomUUID();
  const slug = overrides.slug ?? `ci-room-${roomId.slice(0, 8)}`;
  const topic = overrides.topic ?? { kind: 'system', id: 'machine-learning' };
  const now = world.clock.now;
  await world.db
    .insertInto('rooms.rooms')
    .values({
      room_id: roomId,
      slug,
      name: overrides.name ?? 'Fixture room',
      description: overrides.description ?? 'A CI fixture room about running models.',
      guidelines: overrides.guidelines ?? null,
      kind: 'engine',
      topic_kind: topic.kind,
      topic_id: topic.id,
      maker_account_id: null,
      status: overrides.status ?? 'open',
      made_for: 2,
      opened_at: now,
      ...(overrides.status === 'resting' ? { rested_at: now } : {}),
      created_at: now,
    })
    .execute();
  await world.db
    .insertInto('rooms.discussions')
    .values({
      discussion_id: randomUUID(),
      room_id: roomId,
      kind: 'general',
      title: 'General',
      last_activity_at: now,
      created_at: now,
    })
    .execute();
  const cast = await writeRoomCast(world.db, { roomId, roles: overrides.roles ?? ['explainer', 'skeptic'], now });
  if (cast.kind !== 'written') throw new Error(`the fixture cast was refused: ${JSON.stringify(cast)}`);
  return { roomId, slug };
}

/** A look a person may give a private room: a kit of the closed vocabulary whose palette reads. */
export const sampleLook = {
  palette: { ground: 'midnight', accent: 'sun', ink: 'cream' },
  emblem: { frame: 'circle', glyph: 'ringed-planet' },
  motif: 'constellation',
  motion: 'twinkle',
  cast: { explainer: 'star', skeptic: 'hourglass' },
} as const;

/** The command that makes a private room, for a test to run or to compare. */
export const makePrivateRoomInput = (
  options: { readonly name?: string; readonly friends?: readonly Friend[]; readonly commandId?: string } = {},
) => ({
  version,
  commandId: options.commandId ?? randomUUID(),
  name: options.name ?? 'Sunday gang',
  look: sampleLook,
  friendPersonIds: (options.friends ?? []).map((friend) => friend.person.personId),
});

/**
 * A person makes a private room and the room's ID comes back. The friends named must already be the maker's friends
 * (`befriend`); each is invited, not joined.
 */
export async function makePrivateRoom(
  world: RoomWorld,
  maker: Friend,
  options: { readonly name?: string; readonly friends?: readonly Friend[] } = {},
): Promise<string> {
  return unwrap(await world.rooms.createPrivateRoom(maker.authority, makePrivateRoomInput(options))).roomId;
}

export function unwrap<T>(result: { kind: 'ok'; value: T } | { kind: 'refused'; code: string }): T {
  if (result.kind !== 'ok') throw new Error(`refused: ${result.code}`);
  return result.value;
}

/**
 * Brings a person into an engine room the way the matchmaker leaves them: a member row written straight to the room, at the Lively
 * level (so what the residents say reads whole), with no cap on how many are in. Nobody asks to join an engine room, and a person who
 * left or was removed is never matched with it again, so this refuses (like the command) a person who was in it and is not now.
 * A private room is joined by the command, which an invitation or a link lets a person run.
 */
export async function joinRoom(
  world: RoomWorld,
  person: Friend,
  roomId: string,
): Promise<{ kind: 'ok'; value: { roomId: string } } | { kind: 'refused'; code: string }> {
  const room = await world.db.selectFrom('rooms.rooms').select('kind').where('room_id', '=', roomId).executeTakeFirst();
  if (room?.kind !== 'engine') return world.rooms.join(person.authority, { version, commandId: randomUUID(), roomId });
  const earlier = await world.db
    .selectFrom('rooms.members')
    .select('ended_by')
    .where('room_id', '=', roomId)
    .where('account_id', '=', person.accountId)
    .executeTakeFirst();
  if (earlier !== undefined) return { kind: 'refused', code: 'unavailable' };
  await world.db
    .insertInto('rooms.members')
    .values({ room_id: roomId, account_id: person.accountId, joined_at: world.clock.now, ai_level: 'lively' })
    .execute();
  return { kind: 'ok', value: { roomId } };
}

export async function joined(world: RoomWorld, roomId: string, count: number): Promise<Friend[]> {
  const people: Friend[] = [];
  for (let index = 0; index < count; index++) {
    const person = await seedFriend(world.db, world.friends);
    unwrap(await joinRoom(world, person, roomId));
    people.push(person);
  }
  return people;
}

export const startTopic = async (world: RoomWorld, person: Friend, roomId: string, title = 'Where should it run?') =>
  unwrap(
    await world.rooms.create(person.authority, {
      version,
      commandId: randomUUID(),
      roomId,
      start: { kind: 'topic', title },
    }),
  ).discussionId;

export const say = (world: RoomWorld, person: Friend, roomId: string, discussionId: string, text: string) =>
  world.rooms.send(person.authority, {
    version,
    commandId: randomUUID(),
    roomId,
    discussionId,
    body: { kind: 'text', text },
  });

/** Sends a text message that answers another message of the same discussion. */
export const replyTo = (
  world: RoomWorld,
  person: Friend,
  roomId: string,
  discussionId: string,
  messageId: string,
  text: string,
) =>
  world.rooms.send(person.authority, {
    version,
    commandId: randomUUID(),
    roomId,
    discussionId,
    replyTo: messageId,
    body: { kind: 'text', text },
  });

/** Puts a reaction on a message, or takes it off (`present: false`), under a fresh command ID unless one is given. */
export const reactTo = (
  world: RoomWorld,
  person: Friend,
  roomId: string,
  discussionId: string,
  messageId: string,
  kind: MessageReactionKind,
  present = true,
  commandId: string = randomUUID(),
) => world.rooms.react(person.authority, { version, commandId, roomId, discussionId, messageId, kind, present });

/** Reads a discussion as a page of today does; `emojiReactions: false` as one that was open before D-516. */
export const readDiscussion = async (
  world: RoomWorld,
  person: Friend,
  roomId: string,
  discussionId: string,
  emojiReactions = true,
) =>
  unwrap(
    await world.rooms.readDiscussion(person.authority, {
      version,
      readId: randomUUID(),
      roomId,
      discussionId,
      limit: 50,
      ...(emojiReactions ? { emojiReactions } : {}),
    }),
  );

export const ask = (
  world: RoomWorld,
  person: Friend,
  roomId: string,
  discussionId: string,
  role: 'explainer' | 'skeptic' = 'skeptic',
) =>
  world.rooms.ask(person.authority, {
    version,
    commandId: randomUUID(),
    roomId,
    discussionId,
    residentId: RESIDENT[role],
  });

/** A pointed ask: challenge a message, ask for the other side, or ask about it (D-167). */
export const askAbout = (
  world: RoomWorld,
  person: Friend,
  roomId: string,
  discussionId: string,
  kind: 'challenge' | 'other_side' | 'about',
  messageId: string,
) =>
  world.rooms.ask(person.authority, {
    version,
    commandId: randomUUID(),
    roomId,
    discussionId,
    about: { kind, messageId },
  });

/** Marks a message Useful (or takes the mark back), under a fresh command ID. */
export const markUseful = (
  world: RoomWorld,
  person: Friend,
  roomId: string,
  discussionId: string,
  messageId: string,
  useful = true,
) =>
  world.rooms.markUseful(person.authority, {
    version,
    commandId: randomUUID(),
    roomId,
    discussionId,
    messageId,
    useful,
  });

/** The operator hides a message of an engine room (`rooms hide-message`): members read a marker in its place. */
export async function hideMessage(world: RoomWorld, roomId: string, messageId: string) {
  return engineOperator(world.db).hideMessage({ roomId, messageId, now: world.clock.now });
}

/** Starts a topic from a message of the room (R3 B1). */
export const startTopicFrom = (
  world: RoomWorld,
  person: Friend,
  roomId: string,
  from: { readonly discussionId: string; readonly messageId: string },
  extra: { readonly title?: string; readonly tag?: 'question' | 'debate' | 'explainer' | 'share' } = {},
) =>
  world.rooms.create(person.authority, {
    version,
    commandId: randomUUID(),
    roomId,
    start: { kind: 'message', ...from, ...extra },
  });

/** The room's topics as the person reads them (R3 B2). */
export const topicsOf = async (
  world: RoomWorld,
  person: Friend,
  roomId: string,
  sort: 'hot' | 'new' | 'unanswered' = 'new',
  tag?: 'question' | 'debate' | 'explainer' | 'share',
) => {
  const read = unwrap(
    await world.rooms.topics(person.authority, {
      version,
      readId: randomUUID(),
      roomId,
      sort,
      ...(tag === undefined ? {} : { tag }),
    }),
  );
  if (read.status !== 'ready') throw new Error('expected ready');
  return read.topics;
};

/** The member reads their "while you were away". */
export const dismissAway = (world: RoomWorld, person: Friend, roomId: string) =>
  world.rooms.dismissAway(person.authority, { version, commandId: randomUUID(), roomId });

/**
 * Has this person's lease on the room last until the year 2100, so that a test that moves the clock about keeps a person in the room
 * (a resident wakes only while one is). Nothing in the room's rules reads a lease newer than the clock as anything but fresh.
 */
export async function stayHere(world: RoomWorld, roomId: string, person: Friend): Promise<void> {
  await sql`
    insert into rooms.room_presence (room_id, account_id, last_seen_at)
    values (${roomId}::uuid, ${person.accountId}::uuid, '2100-01-01T00:00:00Z')
    on conflict (room_id, account_id) do update set last_seen_at = excluded.last_seen_at`.execute(world.db);
}

/**
 * Gives a room the person-hours its residents spend from: the time people have had it open on the day of the world's clock, added
 * over every person (v6 5.5). A test about something other than the allowance gives the room plenty; a test of the allowance sets it.
 */
export async function earnPresence(world: RoomWorld, roomId: string, personHours: number): Promise<void> {
  const day = world.clock.now.toISOString().slice(0, 10);
  await sql`
    insert into rooms.room_presence_time (room_id, day, present_ms) values (${roomId}::uuid, ${day}::date, ${Math.round(personHours * 3_600_000)})
    on conflict (room_id) do update set day = excluded.day, present_ms = excluded.present_ms`.execute(world.db);
}
export { befriend };

/** The caller's device says the room is open (or closed): the lease behind a face. */
export const setPresence = (world: RoomWorld, person: Friend, roomId: string, state: 'here' | 'away' = 'here') =>
  world.rooms.setPresence(person.authority, { version, roomId, state });

/** A member's own AI level, keep-out choice or notice acknowledgement, under a fresh command ID. */
export const setPreferences = (
  world: RoomWorld,
  person: Friend,
  roomId: string,
  patch: {
    aiLevel?: 'lively' | 'quieter' | 'off';
    keepOut?: boolean;
    notify?: 'all' | 'mentions' | 'off';
    noticeSeen?: true;
  },
) => world.rooms.setPreferences(person.authority, { version, commandId: randomUUID(), roomId, ...patch });

/** The room as this person reads it, which must be a member's view. */
export async function memberView(world: RoomWorld, person: Friend, roomId: string) {
  const view = unwrap(await world.rooms.read(person.authority, { version, readId: randomUUID(), roomId }));
  if (view.status !== 'member') throw new Error(`expected a member view, got ${view.status}`);
  return view;
}

/**
 * A harness for the nonpersonal `rooms` scope (D-162) over a model, and the scope function that closes its runs: what the
 * worker builds when residents are on. `settings` set the caps the room scope and the ambient share are held to.
 */
export function roomScope(db: Kysely<Database>, model: ModelPort, settings: HarnessSettings = fixtureSettings) {
  const withScope = makeWithProductionScope(db, { enabled: true, lockTimeoutMs: 5_000, scopeId: 'rooms' });
  const harness = makeProductionReasoningHarness(
    postgresProductionHarnessPorts({
      db,
      withProductionScope: withScope,
      enabled: true,
      scopeId: 'rooms',
      model,
      logEvent: silent,
      settings,
    }),
  );
  return { harness, withScope };
}

/**
 * The schemas of a person's own universe. Rooms are conversation, so no room command or job may write a row to any of
 * them (D-167 to D-169); a test that lists a schema that does not exist would pass for ever, so `rowsIn` refuses one.
 */
export const PERSONAL_UNIVERSE_SCHEMAS = [
  'experience',
  'geography',
  'composer',
  'planner',
  'evidence',
  'personal_context',
] as const;

/**
 * How many rows the given schemas hold in all, for proving that a feature wrote nothing there. A schema that has no
 * table (a misspelt name) throws, so the proof cannot hold for the wrong reason.
 */
export async function rowsIn(db: Kysely<Database>, schemas: readonly string[]): Promise<number> {
  const tables = await sql<{ table_schema: string; table_name: string }>`
    select table_schema, table_name from information_schema.tables
    where table_type = 'BASE TABLE' and table_schema = any(${[...schemas]})`.execute(db);
  for (const schema of schemas)
    if (!tables.rows.some((table) => table.table_schema === schema))
      throw new Error(`rowsIn: the schema "${schema}" has no tables`);
  let total = 0;
  for (const table of tables.rows) {
    const row = await sql<{ n: string }>`
      select count(*)::text as n from ${sql.table(`${table.table_schema}.${table.table_name}`)}`.execute(db);
    total += Number(row.rows[0]?.n ?? 0);
  }
  return total;
}
