/**
 * Residents of Rooms v6 over real PostgreSQL and the real reasoning harness with a CI fixture model (never provider output): they wake
 * only while a person has the room open; hold a short scene that ends by asking a present person in by name; spend an allowance that
 * grows with the people here and their messages; welcome an engine room; post a find only for someone who is here; and rest when the
 * world's budget for the day is spent. Every model reply below is scripted by the test, and every passage is a CI fixture.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { holdCast, writeRoomCast } from '@knowscroll/backend/modules/rooms/nest-providers';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { fixtureModel, fixtureSettings } from '../support/fixture-model.js';
import type { FixtureScenario } from '../support/fixture-model-port.js';
import { fixtureRecordingHarness } from '../support/recording-harness.js';
import { feedHeartbeat, find, libraryScroll, memory, never } from '../support/rooms-feed.js';
import {
  earnPresence,
  joined,
  memberView,
  readDiscussion,
  roomScope,
  roomWorld,
  say,
  seedRoom,
  setPreferences,
  setPresence,
  stayHere,
  unwrap,
  type RoomWorld,
} from '../support/rooms.js';
import type { Friend } from '../support/talk.js';

// Ten o'clock UTC on the day the test runs: the job port refuses a start more than a day ahead of the real clock, and the allowance
// counts from midnight UTC.
const today = new Date();
const START = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate(), 10, 0, 0));
const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

const sceneLine = (speaker: string, text: string, cites: readonly string[] = ['e1']) => ({ speaker, text, cites });
const ASK = 'What do you make of that, do you think?';
/** A scene between the library room's two residents, Nova (`r1`) and Halley (`r2`), ending on a question. */
const FOUR_LINES = [
  sceneLine('r1', 'Serving a model batches requests together, which raises throughput.'),
  sceneLine('r2', 'Does it also add latency for each request?'),
  sceneLine('r1', 'The passage says batching can add latency.'),
  sceneLine('r2', ASK, []),
];
const scene = (lines: readonly ReturnType<typeof sceneLine>[] = FOUR_LINES): FixtureScenario => ({
  kind: 'success',
  text: JSON.stringify({ kind: 'scene', lines }),
});

describe('residents of Rooms v6 (real PostgreSQL, CI fixture model)', () => {
  let database: TestDatabase<Database>;
  let world: RoomWorld;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('rooms_residents_v6');
    world = await roomWorld(database, { now: START }, { residentsEnabled: true });
  });
  afterAll(async () => {
    await world.close();
    await database.drop();
  });
  beforeEach(async () => {
    world.clock.now = START;
    // The day on which the room scope ran out of budget is the world's, shared by every room of this database.
    await sql`delete from rooms.residents_rest`.execute(world.db);
    await database.db.updateTable('content.assets').set({ status: 'withdrawn' }).execute();
    // The rooms of earlier tests are closed, so a look at the rooms that have someone in them finds only the room this test made.
    await database.db.updateTable('rooms.rooms').set({ status: 'closed' }).execute();
  });

  const at = (ms: number) => {
    world.clock.now = new Date(START.getTime() + ms);
  };

  /** Two people who said something at the start of the day, in a library room (Nova and Halley), then went quiet. */
  async function quietRoom(options: { readonly engine?: readonly string[] } = {}) {
    at(0);
    const { roomId, slug } = await seedRoom(world);
    const [asha, ravi] = (await joined(world, roomId, 2)) as [Friend, Friend];
    const general = (await memberView(world, asha, roomId)).general.discussionId;
    unwrap(await say(world, asha, roomId, general, 'Hello, glad to be here'));
    // A room that has had people in it all day has earned plenty to spend; the tests of the allowance set their own.
    await earnPresence(world, roomId, 100);
    if (options.engine !== undefined) {
      await world.db.updateTable('rooms.rooms').set({ kind: 'engine' }).where('room_id', '=', roomId).execute();
      expect(await writeRoomCast(world.db, { roomId, roles: options.engine, now: world.clock.now })).toMatchObject({
        kind: 'written',
      });
    }
    return { roomId, slug, asha, ravi, general };
  }
  type Room = Awaited<ReturnType<typeof quietRoom>>;

  const turnsOf = (roomId: string) =>
    world.db.selectFrom('rooms.ai_turns').selectAll().where('room_id', '=', roomId).orderBy('created_at').execute();
  const messagesOf = async (room: Room) => {
    const read = await readDiscussion(world, room.asha, room.roomId, room.general);
    if (read.status !== 'ready') throw new Error('expected ready');
    return read.messages.flatMap((message) => (message.status === 'available' ? [message] : []));
  };
  const aiLines = async (room: Room) =>
    (await messagesOf(room)).flatMap((message) =>
      message.author.kind === 'ai' && message.body.kind === 'text'
        ? [
            {
              name: message.author.name,
              residentId: message.author.residentId,
              trigger: message.trigger,
              text: message.body.text,
            },
          ]
        : [],
    );
  const sceneJobs = async (roomId: string) =>
    Number(
      (
        await sql<{
          n: string;
        }>`select count(*)::text as n from pgboss.job where name = 'rooms.scene-due' and data ->> 'roomId' = ${roomId}`.execute(
          world.db,
        )
      ).rows[0]!.n,
    );

  /** Both people open the room at the world's clock; the look that this queues is the last one in the world's list. */
  async function open(room: Room) {
    unwrap(await setPresence(world, room.asha, room.roomId));
    unwrap(await setPresence(world, room.ravi, room.roomId));
    return world.sceneLooks.at(-1)!.job;
  }

  /** Runs the look and the planning call over a fixture model that plays `plan`. Returns the model. */
  async function plan(room: Room, script: FixtureScenario, settings = fixtureSettings) {
    const look = await open(room);
    const before = world.scenePasses.length;
    await world.decideScene()(look);
    const model = fixtureModel(() => script, { label: 'rooms-scene' });
    const { harness, withScope } = roomScope(world.db, model, settings);
    if (world.scenePasses.length > before) await world.scenePass(harness, withScope)(world.scenePasses.at(-1)!.job);
    return { model, started: world.scenePasses.length > before };
  }

  /** Says the next line of the scene: the person is here, the clock is where the job says. */
  async function nextLine(room: Room, waitMs = 20 * SECOND) {
    const { job, startAfter } = world.scenePasses.at(-1)!;
    expect(job.line).toBeGreaterThan(0);
    at(world.clock.now.getTime() - START.getTime() + waitMs);
    if (startAfter !== undefined) expect(startAfter.getTime()).toBeLessThanOrEqual(world.clock.now.getTime());
    unwrap(await setPresence(world, room.asha, room.roomId));
    unwrap(await setPresence(world, room.ravi, room.roomId));
    const { harness, withScope } = roomScope(
      world.db,
      fixtureModel(() => scene(), { label: 'no-call' }),
    );
    await world.scenePass(harness, withScope)(job);
  }

  describe('a resident wakes only while a person is here', () => {
    it('queues the look at a scene once for each room and slot of two minutes, from the beats of people who are here, and never for a room nobody opens', async () => {
      const room = await quietRoom();
      expect(await sceneJobs(room.roomId)).toBe(0);
      at(6 * MINUTE);
      unwrap(await setPresence(world, room.asha, room.roomId));
      unwrap(await setPresence(world, room.ravi, room.roomId));
      at(6 * MINUTE + 25 * SECOND);
      unwrap(await setPresence(world, room.asha, room.roomId));
      expect(await sceneJobs(room.roomId)).toBe(1);
      at(8 * MINUTE + 5 * SECOND);
      unwrap(await setPresence(world, room.asha, room.roomId));
      expect(await sceneJobs(room.roomId)).toBe(2);
      // Closing the room queues nothing, and a world with residents off queues nothing at all.
      unwrap(await setPresence(world, room.asha, room.roomId, 'away'));
      expect(await sceneJobs(room.roomId)).toBe(2);
      const off = await roomWorld(database, { now: START }, { residentsEnabled: false });
      try {
        const quiet = await seedRoom(off);
        const [person] = (await joined(off, quiet.roomId, 1)) as [Friend];
        unwrap(await setPresence(off, person, quiet.roomId));
        expect(off.sceneLooks).toEqual([]);
      } finally {
        await off.close();
      }
    });

    it('drops a look with nobody here before it reads a thing: no row, no call, no job', async () => {
      const room = await quietRoom();
      at(6 * MINUTE);
      const job = await open(room);
      // Everybody has left by the time the look runs.
      at(6 * MINUTE + 2 * MINUTE);
      const passes = world.scenePasses.length;
      await world.decideScene()(job);
      expect(await turnsOf(room.roomId)).toEqual([]);
      expect(world.scenePasses).toHaveLength(passes);
    });

    it('drops a question nobody is here for before a call, and answers an @mention whoever is here, with the hour full and the allowance spent', async () => {
      const room = await quietRoom();
      at(MINUTE);
      unwrap(await say(world, room.ravi, room.roomId, room.general, 'Why does batching raise throughput?'));
      const check = world.castChecks.at(-1)!;
      at(5 * MINUTE);
      const passes = world.castPasses.length;
      await world.decide({ unstaged: true })(check.job);
      expect(await turnsOf(room.roomId)).toEqual([]);
      expect(world.castPasses).toHaveLength(passes);

      // The hour is full of unprompted turns and the room has earned nothing; a member who names a resident is still answered.
      await sql`delete from rooms.room_presence_time where room_id = ${room.roomId}::uuid`.execute(world.db);
      await sql`
        insert into rooms.ai_turns (turn_id, room_id, resident_id, trigger, state, decided_by, created_at, settled_at, dispatched, role_version, prompt_version, model)
        select gen_random_uuid(), ${room.roomId}::uuid, 'r1', 'memory_refresh', 'declined', 'caps_clear', ${world.clock.now}, ${world.clock.now}, true, 'memory.1', 'p', 'm'
        from generate_series(1, 8)`.execute(world.db);
      unwrap(await say(world, room.asha, room.roomId, room.general, '@Nova what is a batch?'));
      const asked = fixtureModel(
        () => ({
          kind: 'success',
          text: JSON.stringify({
            kind: 'explanation',
            text: 'A batch is a group of requests served together.',
            cites: ['e1'],
          }),
        }),
        { label: 'mention-at-the-ceiling' },
      );
      await world.contribute(fixtureRecordingHarness(world.db, { model: asked }).harness)(world.queued.at(-1)!);
      expect(asked.calls).toHaveLength(1);
      expect((await aiLines(room)).map((line) => line.name)).toEqual(['Nova']);
      const [ledger] = (await turnsOf(room.roomId)).filter((turn) => turn.trigger === 'asked');
      expect(ledger).toMatchObject({ state: 'completed', decided_by: 'asked_bounds' });
    });

    it('drops a turn already paid for when the last lease lapses before the post: nothing is written, the turn stays counted, and the reason is on the row', async () => {
      const room = await quietRoom();
      at(MINUTE);
      unwrap(await say(world, room.ravi, room.roomId, room.general, 'Why does batching raise throughput?'));
      const check = world.castChecks.at(-1)!;
      at(5 * MINUTE);
      await world.decide()(check.job);
      const job = world.castPasses.at(-1)!.job;
      let release: (scenario: FixtureScenario) => void = () => undefined;
      const held = new Promise<FixtureScenario>((resolve) => (release = resolve));
      const slow = fixtureModel(() => ({ kind: 'hold', until: held }), { label: 'lease-lapses' });
      const { harness, withScope } = roomScope(world.db, slow);
      const running = world.pass(harness, withScope)(job);
      await expect.poll(() => slow.calls.length).toBe(1);
      // The person leaves while the model works: their lease is more than a minute old when the answer comes back.
      world.clock.now = new Date(world.clock.now.getTime() + 61 * SECOND);
      release({
        kind: 'success',
        text: JSON.stringify({ kind: 'explanation', text: 'Batching shares one pass over the model.', cites: ['e1'] }),
      });
      await running;
      expect(await aiLines(room)).toEqual([]);
      const [turn] = await turnsOf(room.roomId);
      expect(turn).toMatchObject({
        state: 'failed',
        dispatched: true,
        dropped: 'nobody_here_at_post',
        message_id: null,
      });
    });
  });

  describe('a scene', () => {
    it('holds up to four lines between different residents a short wait apart, and the last asks one present person in by name, once, as a stored mention with a notice', async () => {
      const room = await quietRoom();
      at(6 * MINUTE);
      const { model, started } = await plan(room, scene());
      expect(started).toBe(true);
      // One planning call; the support check of a CI fixture is the harness fixture that finds every sentence supported.
      expect(model.calls).toHaveLength(1);
      const [first] = await turnsOf(room.roomId);
      expect(first).toMatchObject({ trigger: 'scene', state: 'queued', dispatched: true, scene_line: 1 });
      expect(first!.scene_plan).toMatchObject({
        lines: [{ speaker: 'r1' }, { speaker: 'r2' }, { speaker: 'r1' }, { speaker: 'r2' }],
      });
      expect(await aiLines(room)).toEqual([]);

      // Line 1 is said at once; each later line a short wait after the one before, and every one looks at the room first.
      for (let line = 1; line <= 4; line++) {
        const queued = world.scenePasses.at(-1)!;
        expect(queued.job.line).toBe(line);
        await nextLine(room, line === 1 ? 0 : 20 * SECOND);
      }
      const lines = await aiLines(room);
      expect(lines.map((entry) => entry.residentId)).toEqual(['r1', 'r2', 'r1', 'r2']);
      expect(lines.map((entry) => entry.name)).toEqual(['Nova', 'Halley', 'Nova', 'Halley']);
      expect(lines.every((entry) => entry.trigger === 'scene')).toBe(true);
      // Ravi has not written yet, so he is the one the scene asks in: by his handle, first, once.
      const handle = (
        await sql<{
          handle: string;
        }>`select handle from social.profiles where account_id = ${room.ravi.accountId}::uuid`.execute(world.db)
      ).rows[0]!.handle;
      expect(lines[3]!.text).toBe(`@${handle} ${ASK}`);
      expect(lines.slice(0, 3).some((entry) => entry.text.includes('@'))).toBe(false);
      const mentions = await world.db
        .selectFrom('rooms.message_mentions')
        .select(['target_kind', 'account_id', 'start_at', 'length'])
        .where('discussion_id', '=', room.general)
        .execute();
      expect(mentions).toEqual([
        { target_kind: 'person', account_id: room.ravi.accountId, start_at: 0, length: handle.length + 1 },
      ]);
      // The notice's actor is the resident, by the name the room gives it.
      const notices = unwrap(
        await world.notices.list(room.ravi.authority, { version: 'notices.v1', readId: randomUUID() }),
      ).items;
      expect(notices).toMatchObject([
        { kind: 'mention', actor: { kind: 'resident', residentId: 'r2', name: 'Halley' } },
      ]);
      // Asha was not asked and has none.
      expect(
        unwrap(await world.notices.list(room.asha.authority, { version: 'notices.v1', readId: randomUUID() })).items,
      ).toEqual([]);

      // Four turns in the ledger, one for each line said, and the plan is gone with the scene.
      const turns = (await turnsOf(room.roomId)).filter((turn) => turn.trigger === 'scene');
      expect(turns.map((turn) => [turn.scene_line, turn.state, turn.resident_id])).toEqual([
        [1, 'completed', 'r1'],
        [2, 'completed', 'r2'],
        [3, 'completed', 'r1'],
        [4, 'completed', 'r2'],
      ]);
      expect(turns.every((turn) => turn.scene_plan === null)).toBe(true);
      // Nobody is asked about it again: nothing more is queued for the scene.
      expect(world.scenePasses.at(-1)!.job.line).toBe(4);
    });

    it('starts only after five quiet minutes, and never within fifteen of the last, and never right after one until a person writes', async () => {
      const room = await quietRoom();
      at(4 * MINUTE + 59 * SECOND);
      const early = await plan(room, scene());
      expect(early.started).toBe(false);
      expect(early.model.calls).toHaveLength(0);
      expect(await turnsOf(room.roomId)).toEqual([]);

      at(6 * MINUTE);
      expect((await plan(room, scene())).started).toBe(true);
      for (let line = 1; line <= 4; line++) await nextLine(room, line === 1 ? 0 : 20 * SECOND);
      expect((await aiLines(room)).length).toBe(4);

      // Fifteen minutes later nothing starts: the residents wait for a person after a scene.
      at(40 * MINUTE);
      const waiting = await plan(room, scene());
      expect(waiting.started).toBe(false);
      expect((await turnsOf(room.roomId)).filter((turn) => turn.trigger === 'scene')).toHaveLength(4);

      // A person writes; five quiet minutes and fifteen from the last scene's start later, another scene may start, and not before.
      at(41 * MINUTE);
      unwrap(await say(world, room.asha, room.roomId, room.general, 'That was interesting'));
      at(44 * MINUTE);
      expect((await plan(room, scene())).started).toBe(false);
      at(47 * MINUTE);
      expect((await plan(room, scene())).started).toBe(true);
    });

    it('is bounded to the lines the allowance leaves, and a room that has earned less than two lines is refused quietly by its allowance', async () => {
      const room = await quietRoom();
      await earnPresence(world, room.roomId, 1);
      at(6 * MINUTE);
      // Two turns earned: a scene of two lines at most.
      const result = await plan(room, scene(FOUR_LINES));
      expect(result.started).toBe(true);
      // The planner's four lines break the room's bound of two: the plan is refused, and no line is said.
      expect(await aiLines(room)).toEqual([]);
      const [row] = await turnsOf(room.roomId);
      expect(row).toMatchObject({ trigger: 'scene', state: 'failed', dispatched: true, scene_plan: null });

      const poor = await quietRoom();
      await earnPresence(world, poor.roomId, 0.5);
      at(30 * MINUTE);
      const refused = await plan(poor, scene());
      expect(refused.started).toBe(false);
      expect(await turnsOf(poor.roomId)).toMatchObject([
        { trigger: 'scene', state: 'refused', decided_by: 'allowance', dispatched: false },
      ]);
    });

    it('refuses a plan the rules refuse, one resident twice in a row or more than four lines, and says nothing at all', async () => {
      const twice = await quietRoom();
      at(6 * MINUTE);
      const first = await plan(
        twice,
        scene([sceneLine('r1', 'Batching raises throughput.'), sceneLine('r1', ASK, [])]),
      );
      expect(first.started).toBe(true);
      // The harness repairs an invalid reply once; the same reply is invalid again, and the turn ends failed and counted.
      expect(first.model.calls.length).toBeGreaterThanOrEqual(1);
      expect(await aiLines(twice)).toEqual([]);
      expect(await turnsOf(twice.roomId)).toMatchObject([{ trigger: 'scene', state: 'failed', dispatched: true }]);

      const long = await quietRoom();
      at(7 * MINUTE);
      await plan(long, scene([...FOUR_LINES, sceneLine('r1', 'One more?', [])]));
      expect(await aiLines(long)).toEqual([]);
      expect(await turnsOf(long.roomId)).toMatchObject([{ trigger: 'scene', state: 'failed', dispatched: true }]);
    });

    it('is ended by a human message: the next line is not said, and the reason is kept on the first row', async () => {
      const room = await quietRoom();
      at(6 * MINUTE);
      await plan(room, scene());
      await nextLine(room, 0);
      expect(await aiLines(room)).toHaveLength(1);
      at(6 * MINUTE + 10 * SECOND);
      unwrap(await say(world, room.ravi, room.roomId, room.general, 'Hold on, I was reading'));
      await nextLine(room, 10 * SECOND);
      expect((await aiLines(room)).map((entry) => entry.residentId)).toEqual(['r1']);
      const [first] = await turnsOf(room.roomId);
      expect(first).toMatchObject({ trigger: 'scene', state: 'completed', dropped: 'human_spoke', scene_plan: null });
    });

    it('holds the next line while a person types, a bounded number of times, and then ends the scene without interrupting', async () => {
      const room = await quietRoom();
      at(6 * MINUTE);
      await plan(room, scene());
      await nextLine(room, 0);
      for (let round = 0; round <= 3; round++) {
        const queued = world.scenePasses.at(-1)!;
        at(world.clock.now.getTime() - START.getTime() + (round === 0 ? 20 * SECOND : 11 * SECOND));
        unwrap(await setPresence(world, room.asha, room.roomId));
        await holdCast(
          world.db,
          () => world.clock.now,
        )({
          accountId: room.ravi.accountId,
          roomId: room.roomId,
          discussionId: room.general,
        });
        const { harness, withScope } = roomScope(
          world.db,
          fixtureModel(() => scene(), { label: 'no-call' }),
        );
        await world.scenePass(harness, withScope)(queued.job);
        expect(await aiLines(room)).toHaveLength(1);
      }
      const [first] = await turnsOf(room.roomId);
      expect(
        world.scenePasses
          .filter((entry) => entry.job.turnId === first!.turn_id && entry.job.line === 2)
          .map((entry) => entry.job.round),
      ).toEqual([0, 1, 2, 3]);
      expect(first).toMatchObject({ dropped: 'typing_hold', scene_plan: null });
    });

    it('rechecks that a person is here before every line: when the last lease lapses mid-scene no further line is said, and nothing is written', async () => {
      const room = await quietRoom();
      at(6 * MINUTE);
      await plan(room, scene());
      await nextLine(room, 0);
      await nextLine(room, 20 * SECOND);
      expect(await aiLines(room)).toHaveLength(2);
      // Both people leave: more than a minute later the third line finds nobody here.
      const queued = world.scenePasses.at(-1)!;
      expect(queued.job.line).toBe(3);
      at(world.clock.now.getTime() - START.getTime() + 61 * SECOND);
      const { harness, withScope } = roomScope(
        world.db,
        fixtureModel(() => scene(), { label: 'no-call' }),
      );
      await world.scenePass(harness, withScope)(queued.job);
      expect(await aiLines(room)).toHaveLength(2);
      const [first] = await turnsOf(room.roomId);
      expect(first).toMatchObject({ dropped: 'nobody_here_at_post', scene_plan: null });
      expect((await turnsOf(room.roomId)).filter((turn) => turn.trigger === 'scene')).toHaveLength(2);
    });

    it('lets go of a scene whose jobs were lost: after an hour its first row ends failed and counted and its plan is cleared', async () => {
      const room = await quietRoom();
      at(6 * MINUTE);
      await plan(room, scene());
      const [first] = await turnsOf(room.roomId);
      expect(first).toMatchObject({ state: 'queued', scene_line: 1 });
      // Its job never ran: an hour and more on, the next look finds it lost.
      at(6 * MINUTE + 70 * MINUTE);
      await open(room);
      await world.decideScene()(world.sceneLooks.at(-1)!.job);
      const [lapsed] = await turnsOf(room.roomId);
      expect(lapsed).toMatchObject({ trigger: 'scene', state: 'failed', dispatched: true, scene_plan: null });
    });

    it('cuts a storyteller line that states a fact with no passage under it, and goes on with what is left or ends', async () => {
      const room = await quietRoom({ engine: ['explainer', 'skeptic', 'storyteller'] });
      at(6 * MINUTE);
      const cut = [
        sceneLine('r1', 'Serving a model batches requests together, which raises throughput.'),
        sceneLine('r3', 'The first batching systems were built at a telephone company.', []),
        sceneLine('r2', ASK, []),
      ];
      const { model } = await plan(room, scene(cut));
      expect(model.calls).toHaveLength(1);
      const [first] = await turnsOf(room.roomId);
      // The storyteller's line had no passage, so code cut it before anything was said; Nova and Halley go on.
      expect(first!.scene_plan).toMatchObject({ lines: [{ speaker: 'r1' }, { speaker: 'r2' }] });
      for (let line = 1; line <= 2; line++) await nextLine(room, line === 1 ? 0 : 20 * SECOND);
      const said = await aiLines(room);
      expect(said.map((entry) => entry.residentId)).toEqual(['r1', 'r2']);
      expect(said.some((entry) => entry.text.includes('telephone'))).toBe(false);

      // When the cut leaves no scene (the same resident twice, or no closing question) nothing is said at all.
      const other = await quietRoom({ engine: ['explainer', 'skeptic', 'storyteller'] });
      at(30 * MINUTE);
      await plan(
        other,
        scene([
          sceneLine('r1', 'Serving a model batches requests together, which raises throughput.'),
          sceneLine('r3', 'The first batching systems were built at a telephone company.', []),
          sceneLine('r1', 'It also raises latency.'),
          sceneLine('r2', ASK, []),
        ]),
      );
      expect(await aiLines(other)).toEqual([]);
      expect(await turnsOf(other.roomId)).toMatchObject([
        { trigger: 'scene', state: 'declined', dispatched: true, scene_plan: null },
      ]);
    });
  });

  describe('a person a resident may speak to', () => {
    /** The second member's handle, which a scene's closing line starts with. */
    const handleOf = async (person: Friend) =>
      (
        await sql<{
          handle: string;
        }>`select handle from social.profiles where account_id = ${person.accountId}::uuid`.execute(world.db)
      ).rows[0]!.handle;

    /** A library room in which Asha has her AI Off and has the room open, and Ravi, whose AI is on, has not. */
    async function onlyAiOffIsHere() {
      const room = await quietRoom();
      unwrap(await setPreferences(world, room.asha, room.roomId, { aiLevel: 'off' }));
      return room;
    }

    it('answers a question nobody is here for before any call, when the only person here has their AI Off', async () => {
      const room = await onlyAiOffIsHere();
      at(MINUTE);
      unwrap(await say(world, room.ravi, room.roomId, room.general, 'Why does batching raise throughput?'));
      const check = world.castChecks.at(-1)!;
      at(5 * MINUTE);
      unwrap(await setPresence(world, room.asha, room.roomId));
      const passes = world.castPasses.length;
      await world.decide({ unstaged: true })(check.job);
      expect(await turnsOf(room.roomId)).toEqual([]);
      expect(world.castPasses).toHaveLength(passes);
    });

    it('holds no scene for a room in which the only person here has their AI Off: no row, no call, no job', async () => {
      const room = await onlyAiOffIsHere();
      at(6 * MINUTE);
      unwrap(await setPresence(world, room.asha, room.roomId));
      const passes = world.scenePasses.length;
      await world.decideScene()(world.sceneLooks.at(-1)!.job);
      expect(await turnsOf(room.roomId)).toEqual([]);
      expect(world.scenePasses).toHaveLength(passes);
    });

    it('does not welcome an engine room in which the only person here has their AI Off', async () => {
      at(0);
      const { roomId } = await seedRoom(world);
      const [asha, ravi] = (await joined(world, roomId, 2)) as [Friend, Friend];
      await world.db.updateTable('rooms.rooms').set({ kind: 'engine' }).where('room_id', '=', roomId).execute();
      await writeRoomCast(world.db, { roomId, roles: ['explainer', 'skeptic'], now: world.clock.now });
      unwrap(await setPreferences(world, asha, roomId, { aiLevel: 'off' }));
      expect(ravi.accountId).not.toBe(asha.accountId);
      at(6 * MINUTE);
      unwrap(await setPresence(world, asha, roomId));
      const passes = world.scenePasses.length;
      await world.decideScene()(world.sceneLooks.at(-1)!.job);
      expect(await turnsOf(roomId)).toEqual([]);
      expect(world.scenePasses).toHaveLength(passes);
    });

    it('posts no find and refreshes no memory for a room in which the only person here has their AI Off, and does not look at it at all', async () => {
      await libraryScroll(world.db, 'A Scroll for a room with nobody to tell', 5);
      const room = await onlyAiOffIsHere();
      for (let index = 0; index < 12; index++) {
        at((index + 1) * MINUTE);
        unwrap(
          await say(
            world,
            index % 2 === 0 ? room.ravi : room.asha,
            room.roomId,
            room.general,
            `Remark ${index} on running models`,
          ),
        );
      }
      at(30 * MINUTE);
      unwrap(await setPresence(world, room.asha, room.roomId));
      const { heartbeat, model } = feedHeartbeat(world, () => memory(), { unstaged: true });
      expect(await heartbeat.lookAtAll({ signal: never })).toEqual([]);
      const named = await heartbeat.lookAt((await heartbeat.roomBySlug(room.slug))!, never);
      expect(named.find).toEqual({ kind: 'dropped', reason: 'nobody_here' });
      expect(named.memory).toEqual({ kind: 'dropped', reason: 'nobody_here' });
      expect(model.calls).toHaveLength(0);
      expect(await turnsOf(room.roomId)).toEqual([]);
    });

    it('refreshes no memory when the lease lapsed between the heartbeat’s look and its claim: no turn row and no call', async () => {
      const room = await quietRoom();
      for (let index = 0; index < 12; index++) {
        at((index + 1) * MINUTE);
        unwrap(
          await say(
            world,
            index % 2 === 0 ? room.ravi : room.asha,
            room.roomId,
            room.general,
            `Remark ${index} on running models`,
          ),
        );
      }
      // The heartbeat saw Asha here when it chose the room; by the time it reaches the room her lease is more than a minute old.
      at(20 * MINUTE);
      unwrap(await setPresence(world, room.asha, room.roomId));
      const { heartbeat, model } = feedHeartbeat(world, () => memory(), { unstaged: true });
      const [seen] = await heartbeat.lookAtAll({ signal: never });
      expect(seen!.memory.kind).toBe('written');
      await world.db.deleteFrom('rooms.room_memory').where('room_id', '=', room.roomId).execute();
      await world.db.deleteFrom('rooms.ai_turns').where('room_id', '=', room.roomId).execute();
      const callsBefore = model.calls.length;
      at(20 * MINUTE + 61 * SECOND);
      const late = await heartbeat.lookAt((await heartbeat.roomBySlug(room.slug))!, never);
      expect(late.memory).toEqual({ kind: 'dropped', reason: 'nobody_here' });
      expect(model.calls).toHaveLength(callsBefore);
      expect(await turnsOf(room.roomId)).toEqual([]);
    });

    it('asks in the person whose AI is on, when the one who has waited longest has theirs Off', async () => {
      const room = await quietRoom();
      // Asha spoke first and has waited longest, so she would be asked in first: but her AI is Off.
      at(MINUTE);
      unwrap(await say(world, room.ravi, room.roomId, room.general, 'I have just arrived'));
      unwrap(await setPreferences(world, room.asha, room.roomId, { aiLevel: 'off' }));
      at(7 * MINUTE);
      await plan(room, scene());
      for (let line = 1; line <= 4; line++) await nextLine(room, line === 1 ? 0 : 20 * SECOND);
      // Asha's own AI is Off, so what residents said is read as Ravi reads it.
      const lines = await aiLines({ ...room, asha: room.ravi });
      expect(lines[3]!.text).toBe(`@${await handleOf(room.ravi)} ${ASK}`);
    });

    it('never asks in, and so never begins a scene for, a person who keeps their messages out', async () => {
      const room = await quietRoom();
      // Ravi has never written, so he would be asked in first: but he keeps his messages out of what residents read.
      unwrap(await setPreferences(world, room.ravi, room.roomId, { keepOut: true }));
      at(6 * MINUTE);
      await plan(room, scene());
      for (let line = 1; line <= 4; line++) await nextLine(room, line === 1 ? 0 : 20 * SECOND);
      expect((await aiLines(room))[3]!.text).toBe(`@${await handleOf(room.asha)} ${ASK}`);

      // With nobody else to ask the scene is not begun at all: no row, no call.
      const alone = await quietRoom();
      unwrap(await setPreferences(world, alone.asha, alone.roomId, { keepOut: true }));
      unwrap(await setPreferences(world, alone.ravi, alone.roomId, { keepOut: true }));
      at(40 * MINUTE);
      const result = await plan(alone, scene());
      expect(result.started).toBe(false);
      expect(result.model.calls).toHaveLength(0);
      expect(await turnsOf(alone.roomId)).toEqual([]);
    });
  });

  describe('the person-here check is made after the room is locked', () => {
    it('drops a find whose last lease lapsed while the post waited for the room lock', async () => {
      await libraryScroll(world.db, 'A Scroll about waiting for a lock', 5);
      const { roomId, slug } = await seedRoom(world);
      const [person] = (await joined(world, roomId, 1)) as [Friend];
      await earnPresence(world, roomId, 100);
      unwrap(await setPresence(world, person, roomId));
      let release: (scenario: FixtureScenario) => void = () => undefined;
      const held = new Promise<FixtureScenario>((resolve) => (release = resolve));
      const { heartbeat, model } = feedHeartbeat(world, () => ({ kind: 'hold', until: held }), { unstaged: true });
      const running = heartbeat.lookAt((await heartbeat.roomBySlug(slug))!, never);
      await expect.poll(() => model.calls.length).toBe(1);
      // Somebody else holds the room's row; the post waits for it, and the lease lapses while it does.
      let letGo: () => void = () => undefined;
      const open = new Promise<void>((resolve) => (letGo = resolve));
      let taken: () => void = () => undefined;
      const holding = new Promise<void>((resolve) => (taken = resolve));
      const holder = world.db.transaction().execute(async (trx) => {
        await sql`select 1 from rooms.rooms where room_id = ${roomId}::uuid for update`.execute(trx);
        taken();
        await open;
      });
      await holding;
      release(find());
      await expect
        .poll(async () =>
          Number(
            (
              await sql<{
                n: string;
              }>`select count(*)::text as n from pg_stat_activity where wait_event_type = 'Lock' and datname = current_database()`.execute(
                world.db,
              )
            ).rows[0]!.n,
          ),
        )
        .toBeGreaterThan(0);
      world.clock.now = new Date(world.clock.now.getTime() + 61 * SECOND);
      letGo();
      await holder;
      expect((await running).find).toEqual({ kind: 'dropped', reason: 'nobody_here_at_post' });
    });
  });

  describe('the allowance', () => {
    it('adds the time between a person’s beats while their lease holds, adds nothing for a gap, and starts again each UTC day', async () => {
      const room = await quietRoom();
      const row = () =>
        sql<{
          day: string;
          present_ms: string;
        }>`select day::text, present_ms::text from rooms.room_presence_time where room_id = ${room.roomId}::uuid`
          .execute(world.db)
          .then((result) => result.rows[0]);
      await sql`delete from rooms.room_presence_time where room_id = ${room.roomId}::uuid`.execute(world.db);
      at(2 * HOUR);
      unwrap(await setPresence(world, room.asha, room.roomId));
      expect(await row()).toBeUndefined();
      at(2 * HOUR + 25 * SECOND);
      unwrap(await setPresence(world, room.asha, room.roomId));
      unwrap(await setPresence(world, room.ravi, room.roomId));
      at(2 * HOUR + 50 * SECOND);
      unwrap(await setPresence(world, room.asha, room.roomId));
      expect(Number((await row())!.present_ms)).toBe(50 * SECOND);
      // A gap of ten minutes earns nothing, and the first beat after it earns nothing yet.
      at(2 * HOUR + 11 * MINUTE);
      unwrap(await setPresence(world, room.asha, room.roomId));
      expect(Number((await row())!.present_ms)).toBe(50 * SECOND);
      // A beat that falls across midnight counts toward the day it landed in, and the day before is not carried over: one row stays.
      const before = (await row())!.day;
      world.clock.now = new Date(START.getTime() + 14 * HOUR - 5 * SECOND);
      unwrap(await setPresence(world, room.asha, room.roomId));
      world.clock.now = new Date(START.getTime() + 14 * HOUR + 20 * SECOND);
      unwrap(await setPresence(world, room.asha, room.roomId));
      const after = (await row())!;
      expect(after.present_ms).toBe('25000');
      expect(after.day).not.toBe(before);
    });

    it('reserves the lines a scene has planned: a find decided while the scene runs is refused when the allowance is just what the scene needs, and the lines never said are given back when it stops', async () => {
      await libraryScroll(world.db, 'A Scroll that arrives during a scene', 5);
      const room = await quietRoom();
      // One message and one and nine tenths person-hours earn four turns: exactly one scene of four lines, and no more.
      await earnPresence(world, room.roomId, 1.9);
      at(6 * MINUTE);
      await plan(room, scene());
      const { heartbeat, model } = feedHeartbeat(world, () => find(), { unstaged: true });
      const during = await heartbeat.lookAt((await heartbeat.roomBySlug(room.slug))!, never);
      expect(during.find).toEqual({ kind: 'refused', cap: 'allowance' });
      expect(model.calls).toHaveLength(0);
      // The refusal compared what the scene holds as well as what it has said: one line paid for and three to come.
      const refused = (await turnsOf(room.roomId)).find((turn) => turn.trigger === 'feed_find')!;
      expect(refused).toMatchObject({ state: 'refused', decided_by: 'allowance' });
      expect(refused.caps).toMatchObject({ spentToday: 4, roomLastHour: 4 });

      // A scene that stops after its first line gives back the three it did not say, and the room may then post a find.
      const stopped = await quietRoom();
      await earnPresence(world, stopped.roomId, 1.9);
      at(40 * MINUTE);
      await plan(stopped, scene());
      await nextLine(stopped, 0);
      at(40 * MINUTE + 10 * SECOND);
      unwrap(await say(world, stopped.ravi, stopped.roomId, stopped.general, 'Hold on, I was reading'));
      await nextLine(stopped, 10 * SECOND);
      expect((await aiLines(stopped)).map((entry) => entry.residentId)).toEqual(['r1']);
      const after = feedHeartbeat(world, () => find(), { unstaged: true });
      const allowed = await after.heartbeat.lookAt((await after.heartbeat.roomBySlug(stopped.slug))!, never);
      expect(allowed.find.kind).toBe('posted');
    });

    it('says the residents are resting today for everyone once the scope’s day is spent, speaks nowhere until it is over, and wakes the next day', async () => {
      const room = await quietRoom();
      expect((await memberView(world, room.asha, room.roomId)).residentsResting).toBeUndefined();
      at(6 * MINUTE);
      const spent = {
        ...fixtureSettings,
        caps: { ...fixtureSettings.caps, scope: { requestsPerDay: 0, tokensPerDay: 0 } },
      };
      const first = await plan(room, scene(), spent);
      expect(first.model.calls).toHaveLength(0);
      expect(await turnsOf(room.roomId)).toMatchObject([{ trigger: 'scene', state: 'failed', dispatched: false }]);
      expect((await memberView(world, room.asha, room.roomId)).residentsResting).toBe(true);
      expect((await memberView(world, room.ravi, room.roomId)).residentsResting).toBe(true);

      // Nowhere does a resident speak unprompted any more: not a scene, not an answer to a question.
      const other = await quietRoom();
      at(7 * MINUTE);
      expect((await plan(other, scene())).started).toBe(false);
      unwrap(await say(world, other.ravi, other.roomId, other.general, 'Why does batching raise throughput?'));
      const check = world.castChecks.at(-1)!;
      at(12 * MINUTE);
      await world.decide()(check.job);
      expect(await turnsOf(other.roomId)).toEqual([]);

      // The next UTC day it is over.
      world.clock.now = new Date(START.getTime() + 24 * HOUR + MINUTE);
      expect((await memberView(world, room.asha, room.roomId)).residentsResting).toBeUndefined();
    });
  });

  describe('the welcome of an engine room', () => {
    it('is the explainer’s first message with one opening question, said to the first person who has the room open, and once', async () => {
      at(0);
      const { roomId } = await seedRoom(world);
      const [asha, ravi] = (await joined(world, roomId, 2)) as [Friend, Friend];
      await world.db.updateTable('rooms.rooms').set({ kind: 'engine' }).where('room_id', '=', roomId).execute();
      await writeRoomCast(world.db, { roomId, roles: ['explainer', 'skeptic'], now: world.clock.now });
      const general = (await memberView(world, asha, roomId)).general.discussionId;
      const room: Room = { roomId, slug: '', asha, ravi, general };

      // With nobody here the look is dropped before any call: nothing is written.
      unwrap(await setPresence(world, asha, roomId));
      const look = world.sceneLooks.at(-1)!.job;
      at(5 * MINUTE);
      await world.decideScene()(look);
      expect(await turnsOf(roomId)).toEqual([]);

      at(6 * MINUTE);
      unwrap(await setPresence(world, asha, roomId));
      const welcome: FixtureScenario = {
        kind: 'success',
        text: JSON.stringify({
          kind: 'scene',
          lines: [sceneLine('r1', 'Welcome. Serving a model batches requests together. What are you curious about?')],
        }),
      };
      const model = fixtureModel(() => welcome, { label: 'rooms-welcome' });
      const { harness, withScope } = roomScope(world.db, model);
      await world.decideScene()(world.sceneLooks.at(-1)!.job);
      await world.scenePass(harness, withScope)(world.scenePasses.at(-1)!.job);
      await world.scenePass(harness, withScope)(world.scenePasses.at(-1)!.job);
      expect(model.calls).toHaveLength(1);
      const lines = await aiLines(room);
      expect(lines).toMatchObject([{ residentId: 'r1', trigger: 'room_opened' }]);
      expect(lines[0]!.text.match(/\?/gu)).toHaveLength(1);
      expect(await turnsOf(roomId)).toMatchObject([
        { trigger: 'room_opened', state: 'completed', scene_plan: null, decided_by: 'caps_clear' },
      ]);

      // A room is welcomed once, and a library room is not welcomed at all.
      at(30 * MINUTE);
      unwrap(await setPresence(world, ravi, roomId));
      await world.decideScene()(world.sceneLooks.at(-1)!.job);
      expect((await turnsOf(roomId)).filter((turn) => turn.trigger === 'room_opened')).toHaveLength(1);
      at(31 * MINUTE);
      const library = await seedRoom(world);
      const [person, other] = (await joined(world, library.roomId, 2)) as [Friend, Friend];
      const libraryGeneral = (await memberView(world, person, library.roomId)).general.discussionId;
      await earnPresence(world, library.roomId, 100);
      await plan({ ...library, asha: person, ravi: other, general: libraryGeneral }, welcome);
      expect((await turnsOf(library.roomId)).filter((turn) => turn.trigger === 'room_opened')).toEqual([]);
    });
  });

  describe('news: a released Scroll on the room’s topic', () => {
    async function listening() {
      const { roomId, slug } = await seedRoom(world);
      const people = (await joined(world, roomId, 2)) as [Friend, Friend];
      await earnPresence(world, roomId, 100);
      return { roomId, slug, people };
    }

    it('posts one find while someone is here and none while nobody is, and never looks at an empty room at all', async () => {
      await libraryScroll(world.db, 'A new Scroll about serving', 5);
      const empty = await listening();
      const here = await listening();
      await stayHere(world, here.roomId, here.people[0]);
      const { heartbeat, model } = feedHeartbeat(world, () => find(), { unstaged: true });
      // The heartbeat looks only at the room someone has open.
      const looks = await heartbeat.lookAtAll({ signal: never });
      expect(looks.map((look) => look.room)).toEqual([here.slug]);
      expect(looks[0]!.find.kind).toBe('posted');
      expect(model.calls).toHaveLength(1);
      // A look at the empty room, even one an operator names, is dropped before a call.
      const named = await heartbeat.lookAt((await heartbeat.roomBySlug(empty.slug))!, never);
      expect(named.find).toEqual({ kind: 'dropped', reason: 'nobody_here' });
      expect(model.calls).toHaveLength(1);
      expect(await turnsOf(empty.roomId)).toEqual([]);
    });

    it('drops a find that was paid for when the last person has left before it is posted', async () => {
      await libraryScroll(world.db, 'Another new Scroll about serving', 5);
      const room = await listening();
      unwrap(await setPresence(world, room.people[0], room.roomId));
      let release: (scenario: FixtureScenario) => void = () => undefined;
      const held = new Promise<FixtureScenario>((resolve) => (release = resolve));
      const { heartbeat, model } = feedHeartbeat(world, () => ({ kind: 'hold', until: held }), { unstaged: true });
      const running = heartbeat.lookAt((await heartbeat.roomBySlug(room.slug))!, never);
      await expect.poll(() => model.calls.length).toBe(1);
      world.clock.now = new Date(world.clock.now.getTime() + 61 * SECOND);
      release(find());
      expect((await running).find).toEqual({ kind: 'dropped', reason: 'nobody_here_at_post' });
      expect(await turnsOf(room.roomId)).toMatchObject([
        { trigger: 'feed_find', state: 'failed', dispatched: true, dropped: 'nobody_here_at_post' },
      ]);
      const discussions = await world.db
        .selectFrom('rooms.discussions')
        .select('kind')
        .where('room_id', '=', room.roomId)
        .execute();
      expect(discussions.filter((row) => row.kind === 'find')).toEqual([]);
    });
  });
});
