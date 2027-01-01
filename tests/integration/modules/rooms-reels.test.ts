/**
 * "Make it a Reel" (#966, Rooms v6 PR 8, D-500) over real PostgreSQL and a fake cutroom-v2 that has the real routes and rules. A member
 * asks for a Reel of a library Scroll shared in a discussion. A Reel the library holds is posted at once for nothing; otherwise the ask
 * joins the world's one queue, and the worker's feed orders the oldest queued recipe from cutroom-v2 (one job at a time), follows the job,
 * and posts the Reel or a failure card to every room that asked. Evidence label: CI fixture accounts, the real use cases, the real order,
 * follow, copy and publication code, a fake engine over small ffmpeg-made clips. No provider is called and nothing is paid.
 *
 * What is proved here: the free path counts nothing; one order is placed for a recipe asked for twice (both rooms get the Reel); the
 * engine being busy leaves a request queued and nothing is sent; a failed job posts a failure card and counts nothing; the three limits
 * of a UTC day refuse with their own words and reset at midnight; a Scroll with no recipe, a made-to-order Scroll and a forged ask are
 * `unavailable` and show no button; a person who left or deleted their account is not named, and the Reel still posts; a retried ask and
 * a redelivered feed make one request, one order and one card; a world with no Reel maker queues nothing and says so; account deletion
 * deletes the requests that never reached the engine and lets go of the rest; a room's purge deletes its requests.
 */
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'kysely';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eraseCurrentAccount } from '@knowscroll/backend/erasure-registry';
import { createBoss } from '@knowscroll/backend/infrastructure/jobs';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import {
  composeCutroomV2Operator,
  composeReelOrders,
  postgresCutroomV2Ledger,
} from '@knowscroll/backend/modules/content/nest-providers';
import { deleteAccountFor } from '@knowscroll/backend/modules/identity/nest-providers';
import { RECIPES, RECIPE_KEYS } from '../../../packages/backend/src/modules/content/domain/library/index.js';
import { giveOnlyTo, giveToEverybody } from '../support/access.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { claimsOf, resultFor, seedTwin } from '../support/cutroom-v2-twin.js';
import { insertCutroomV2Reel, setTwinClaims } from '../support/cutroom-v2-reel.js';
import {
  makeClip,
  measureMp4,
  startFakeCutroomV2,
  type FakeCutroomV2,
  type FakeMp4,
} from '../support/fake-cutroom-v2.js';
import { clearRecordingPerson, recordingPerson } from '../support/recording-person.js';
import { libraryScroll } from '../support/rooms-feed.js';
import {
  joinRoom,
  makePrivateRoom,
  memberView,
  readDiscussion,
  roomWorld,
  seedRoom,
  startTopic,
  unwrap,
  type RoomWorld,
} from '../support/rooms.js';
import { befriend, seedFriend, type Friend } from '../support/talk.js';

const version = 'rooms.v1' as const;
const ffprobe =
  ['/usr/bin/ffprobe', '/opt/homebrew/bin/ffprobe', '/usr/local/bin/ffprobe'].find((path) => existsSync(path)) ??
  'ffprobe';
const DAY_START = new Date('2026-12-12T08:00:00Z');
const caps = { enabled: true, personDailyCap: 2, roomDailyCap: 3, worldDailyCap: 20 } as const;

describe('Make it a Reel (fake cutroom-v2, real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let fake: FakeCutroomV2;
  let root: string;
  let mediaRoot: string;
  let clip: FakeMp4;
  let clipPath: string;
  let world: RoomWorld;
  let boss: ReturnType<typeof createBoss>;
  const clock = { now: DAY_START };
  /** How many requests the fake had received before this test: the fake is one for the whole file. */
  let postsBefore = 0;
  const posted = () => fake.posts.length - postsBefore;
  const worlds: RoomWorld[] = [];
  /** Each test that orders takes the next recipe: an order is one for each twin revision, and a published Reel is for good. */
  let next = 0;
  /** Recipes a test took and never ordered or gave a Reel: the next test may take them again, as the library holds only so many. */
  const free: (typeof RECIPE_KEYS)[number][] = [];
  let taken: (typeof RECIPE_KEYS)[number][] = [];
  const kept = new Set<string>();

  beforeAll(async () => {
    database = await createTestDatabase<Database>('rooms_reels');
    // The media store refuses a path that goes through a symbolic link, and a Mac's temporary folder does.
    root = await realpath(await mkdtemp(join(tmpdir(), 'ks-rooms-reels-')));
    mediaRoot = join(root, 'media');
    clipPath = join(root, 'clip.mp4');
    await makeClip(clipPath, 21);
    clip = await measureMp4(clipPath, ffprobe);
    fake = await startFakeCutroomV2();
    world = await roomWorld(database, clock, { reel: caps });
    worlds.push(world);
    boss = createBoss(database.settings, 'producer', { onError: () => undefined, onWarning: () => undefined });
    await boss.start();
  });
  afterAll(async () => {
    await boss.stop({ graceful: false });
    for (const each of worlds) await each.close();
    await fake.close();
    await database.drop();
    await rm(root, { recursive: true, force: true });
  });
  beforeEach(() => {
    clock.now = DAY_START;
    postsBefore = fake.posts.length;
  });
  afterEach(async () => {
    fake.setPostMode('ok');
    // Nothing is left in flight or in the queue for the next test (one job at a time, D-473).
    const ledger = postgresCutroomV2Ledger(db());
    for (let open = await ledger.inFlight(); open !== undefined; open = await ledger.inFlight()) {
      if (open.state === 'dispatched') await ledger.advance(open.id, { kind: 'unknown', code: 'test_cleanup' });
      if (open.state === 'dispatched' || open.state === 'unknown')
        await ledger.advance(open.id, { kind: 'written_off', reason: 'test cleanup' });
      else await ledger.finish(open.id, { status: 'failed', code: 'cost_not_reported' });
    }
    await sql`delete from rooms.reel_requests`.execute(db());
    const ordered = new Set(
      (
        await sql<{ recipe_key: string }>`select distinct recipe_key from content.cutroom_v2_orders`.execute(db())
      ).rows.map((row) => row.recipe_key),
    );
    for (const key of taken) if (!ordered.has(key) && !kept.has(key)) free.push(key);
    taken = [];
  });

  const db = () => database.db;
  const person = () => seedFriend(world.db, world.friends);
  /** The order port of the worker; `now` is the clock of the rule that a recipe failed today is not ordered again today (default: the real one). */
  const orders = (now?: () => Date) =>
    composeReelOrders(db(), {
      world: 'ci',
      origin: fake.url,
      token: fake.token,
      mediaRoot,
      ffprobePath: ffprobe,
      dispatchGraceMs: 0,
      ...(now === undefined ? {} : { now }),
    });
  const operator = () =>
    composeCutroomV2Operator(db(), {
      world: 'ci',
      origin: fake.url,
      token: fake.token,
      mediaRoot,
      ffprobePath: ffprobe,
      dispatchGraceMs: 0,
    });
  const feed = () => world.reelFeed(orders());
  /** A turn of the feed run a day and a half later, as the content rule sees the clock. */
  const feedTomorrow = () => world.reelFeed(orders(() => new Date(Date.now() + 36 * 3_600_000)));

  /** A library Scroll with a recipe and a twin a Reel can be made from, and a card that is available. */
  async function scroll(claims = 8) {
    const again = free.pop();
    const key = again ?? RECIPE_KEYS[next++];
    if (key === undefined) throw new Error('the library plan has no recipe left for this test');
    const recipe = RECIPES[key];
    if (again === undefined) await seedTwin(db(), recipe, claimsOf(claims));
    else
      await setTwinClaims(
        db(),
        { assetId: recipe.assetId, revision: 1, unit: recipe.explanationUnitId },
        claimsOf(claims),
      );
    taken.push(key);
    return { key, recipe, assetId: recipe.assetId };
  }

  /** The Reel the library already holds of a Scroll (a CI fixture inserted as cutroom-v2's would be). */
  async function libraryHolds(made: Awaited<ReturnType<typeof scroll>>) {
    kept.add(made.key);
    const reel = await insertCutroomV2Reel(
      db(),
      {
        twin: { assetId: made.assetId, revision: 1, unit: made.recipe.explanationUnitId },
        shots: [{ start_s: 0, end_s: 3, facts: ['c1'] }],
        recipe: made.key,
      },
      made.recipe,
      false,
    );
    return reel;
  }

  /** An engine room that `count` people have joined, and a discussion in it. */
  async function room(count = 2, theWorld = world) {
    const { roomId } = await seedRoom(theWorld);
    const people: Friend[] = [];
    for (let index = 0; index < count; index++) {
      const one = await seedFriend(theWorld.db, theWorld.friends);
      unwrap(await joinRoom(theWorld, one, roomId));
      people.push(one);
    }
    const discussionId = await startTopic(theWorld, people[0]!, roomId, 'Something to make a Reel of');
    return { roomId, discussionId, people };
  }

  /** Shares a Scroll card in the discussion; returns the message that shows it. */
  async function share(
    where: { roomId: string; discussionId: string },
    who: Friend,
    assetId: string,
    theWorld = world,
  ) {
    return unwrap(
      await theWorld.rooms.send(who.authority, {
        version,
        commandId: randomUUID(),
        roomId: where.roomId,
        discussionId: where.discussionId,
        body: { kind: 'content', target: { assetId, assetRevision: 1 } },
      }),
    ).messageId;
  }

  const requestReel = (
    where: { roomId: string; discussionId: string },
    who: Friend,
    messageId: string,
    commandId: string = randomUUID(),
    theWorld = world,
  ) =>
    theWorld.rooms.requestReel(who.authority, {
      version,
      commandId,
      roomId: where.roomId,
      discussionId: where.discussionId,
      messageId,
    });

  /** A request that was accepted: the acceptance. */
  async function asked(
    where: { roomId: string; discussionId: string },
    who: Friend,
    messageId: string,
    theWorld = world,
  ) {
    return unwrap(await requestReel(where, who, messageId, randomUUID(), theWorld));
  }

  const viewOf = async (where: { roomId: string; discussionId: string }, who: Friend, theWorld = world) => {
    const view = unwrap(
      await theWorld.rooms.readDiscussion(who.authority, {
        version,
        readId: randomUUID(),
        roomId: where.roomId,
        discussionId: where.discussionId,
        limit: 50,
      }),
    );
    if (view.status !== 'ready') throw new Error('expected a ready discussion');
    return view.messages;
  };
  const stateOf = async (where: { roomId: string; discussionId: string }, who: Friend, messageId: string) => {
    const message = (await viewOf(where, who)).find((entry) => entry.messageId === messageId);
    return message?.status === 'available' ? message.reel : undefined;
  };
  const cardsOf = async (where: { roomId: string; discussionId: string }, who: Friend) =>
    (await viewOf(where, who)).flatMap((message) => (message.status === 'reel_card' ? [message] : []));
  const requestRows = async () =>
    (
      await sql<{
        state: string;
        joined: boolean;
        account_id: string | null;
        attempt_id: string | null;
        recipe_key: string;
        room_id: string | null;
        engine_ran: boolean;
      }>`select state, joined, account_id, attempt_id, recipe_key, room_id, engine_ran from rooms.reel_requests order by created_at, request_id`.execute(
        db(),
      )
    ).rows;

  /** Finishes the newest job at the fake as an approved cut that cites the facts that were sent (or as `over` says, say not approved). */
  function finishNewestJob(over: Parameters<typeof resultFor>[3] = {}) {
    const job = [...fake.jobs.values()].at(-1)!;
    job.mp4Path = clipPath;
    const sent = JSON.parse(fake.posts.at(-1)!) as { facts: { id: string; text: string }[] };
    fake.finish(job.id, {
      result: resultFor({ jobId: job.id, requestId: job.requestId ?? '' }, sent.facts, clip, over),
    });
    return job;
  }

  describe('the free path', () => {
    it('posts the Reel the library holds at once, counts nothing and writes no request', async () => {
      const where = await room();
      const [asha, ravi] = where.people as [Friend, Friend];
      const made = await scroll();
      const reel = await libraryHolds(made);
      const messageId = await share(where, asha, made.assetId);
      expect(await stateOf(where, ravi, messageId)).toEqual({ state: 'can_ask' });

      const posts = fake.posts.length;
      expect(await asked(where, ravi, messageId)).toMatchObject({ result: 'posted', messageId });
      const [card] = await cardsOf(where, asha);
      expect(card).toMatchObject({
        status: 'reel_card',
        card: { state: 'ready', reel: { status: 'available', target: { assetId: reel.assetId } } },
        askedBy: { personId: ravi.person.personId },
      });
      expect(await requestRows()).toEqual([]);
      expect(fake.posts.length).toBe(posts);
      // The same Reel is not posted twice into one discussion.
      expect(await asked(where, asha, messageId)).toMatchObject({ result: 'already_there' });
      expect(await cardsOf(where, asha)).toHaveLength(1);
    });

    it('counts against no limit, however many a person asks, and a world with no Reel maker still posts it', async () => {
      const off = await roomWorld(database, clock, {});
      worlds.push(off);
      const where = await room(1, off);
      const [asha] = where.people as [Friend];
      for (let index = 0; index < caps.personDailyCap + 2; index++) {
        const made = await scroll();
        await libraryHolds(made);
        const messageId = await share(where, asha, made.assetId, off);
        expect(await asked(where, asha, messageId, off)).toMatchObject({ result: 'posted' });
      }
      expect(await cardsOf(where, asha)).toHaveLength(caps.personDailyCap + 2);
    });
  });

  describe('the queue and the feed', () => {
    it('queues an ask, orders it once, follows the job and posts the Reel with the name of who asked', async () => {
      const where = await room();
      const [asha, ravi] = where.people as [Friend, Friend];
      const made = await scroll();
      const messageId = await share(where, asha, made.assetId);
      expect(await stateOf(where, ravi, messageId)).toEqual({ state: 'can_ask' });

      const accepted = await asked(where, ravi, messageId);
      expect(accepted).toMatchObject({ result: 'queued', ahead: 0 });
      expect(world.reelFeeds.length).toBeGreaterThan(0);
      // Anyone in the room sees where it stands, and nothing was ordered by asking.
      expect(await stateOf(where, asha, messageId)).toEqual({ state: 'queued', ahead: 0 });
      expect(await stateOf(where, ravi, messageId)).toEqual({ state: 'queued', ahead: 0 });
      expect(posted()).toBe(0);

      await feed()();
      expect(posted()).toBe(1);
      expect(await requestRows()).toMatchObject([{ state: 'making', joined: false }]);
      expect(await stateOf(where, asha, messageId)).toEqual({ state: 'making' });
      expect(await cardsOf(where, asha)).toEqual([]);

      // The job runs: nothing changes and nothing more is sent.
      await feed()();
      expect(posted()).toBe(1);

      finishNewestJob();
      await feed()();
      const [card] = await cardsOf(where, asha);
      expect(card).toMatchObject({
        card: { state: 'ready', reel: { status: 'available', metadata: { kind: 'reel' } } },
        askedBy: { personId: ravi.person.personId },
      });
      expect(await requestRows()).toMatchObject([{ state: 'ready' }]);
      expect(await stateOf(where, asha, messageId)).toMatchObject({ state: 'ready' });
      // The Reel is the library's now: the next ask for this Scroll is the free path.
      const again = await share(where, asha, made.assetId);
      expect(await asked(where, asha, again)).toMatchObject({ result: 'already_there' });
    });

    it('leaves a request queued while another job holds the engine, sends nothing, and orders it when the engine is free', async () => {
      const where = await room();
      const [asha, ravi] = where.people as [Friend, Friend];
      const other = await scroll();
      const mine = await scroll();
      // An operator's order holds the engine: one job at a time in the world (D-473).
      const operated = await operator().order({ recipeKey: other.key });
      expect(operated).toMatchObject({ kind: 'accepted' });
      const posts = fake.posts.length;

      const messageId = await share(where, asha, mine.assetId);
      await asked(where, ravi, messageId);
      await feed()();
      await feed()();
      expect(fake.posts.length).toBe(posts);
      expect(await requestRows()).toMatchObject([{ state: 'queued', attempt_id: null }]);
      expect(await stateOf(where, asha, messageId)).toEqual({ state: 'queued', ahead: 0 });

      // The operator's job ends; the next turn orders the waiting request.
      fake.finish([...fake.jobs.values()].at(-1)!.id, { failed: true });
      await operator().follow({ recipeKey: other.key });
      await feed()();
      expect(fake.posts.length).toBe(posts + 1);
      expect(await requestRows()).toMatchObject([{ state: 'making' }]);
    });

    it('leaves a request queued, and sends nothing, while cutroom-v2 does not answer its health check', async () => {
      const where = await room(1);
      const [asha] = where.people as [Friend];
      const made = await scroll();
      const messageId = await share(where, asha, made.assetId);
      await asked(where, asha, messageId);
      const deaf = composeReelOrders(db(), {
        world: 'ci',
        origin: fake.url,
        token: 'a-token-the-fake-does-not-know-0123456789',
        mediaRoot,
        ffprobePath: ffprobe,
        dispatchGraceMs: 0,
      });
      await world.reelFeed(deaf)();
      expect(posted()).toBe(0);
      expect(await requestRows()).toMatchObject([{ state: 'queued', attempt_id: null }]);
      // The engine is back: the same request is ordered at the next turn, once.
      await feed()();
      expect(posted()).toBe(1);
      expect(await requestRows()).toMatchObject([{ state: 'making' }]);
    });

    describe('a job that was paid for and did not pass', () => {
      /** Orders a Scroll, lets the engine finish its job, and ends it the way `end` says. */
      async function failsAfterTheEngineRan(
        where: { roomId: string; discussionId: string },
        who: Friend,
        end: 'job_failed' | 'not_approved',
      ) {
        const made = await scroll();
        const messageId = await share(where, who, made.assetId);
        await asked(where, who, messageId);
        await feed()();
        if (end === 'job_failed') fake.finish([...fake.jobs.values()].at(-1)!.id, { failed: true });
        else finishNewestJob({ approved: false });
        await feed()();
        return { made, messageId };
      }

      it.each(['job_failed', 'not_approved'] as const)(
        'counts it (%s): the card says it did not pass its check, the place is used up and the recipe is not made again today',
        async (end) => {
          const where = await room(1);
          const [asha] = where.people as [Friend];
          const { made, messageId: failing } = await failsAfterTheEngineRan(where, asha, end);

          expect(await requestRows()).toMatchObject([{ state: 'failed', engine_ran: true }]);
          const [card] = await cardsOf(where, asha);
          expect(card).toMatchObject({ card: { state: 'failed', scroll: { status: 'available' }, engineRan: true } });
          expect(await stateOf(where, asha, failing)).toEqual({ state: 'failed' });
          // The same Scroll shared again shows the same, and the ask is refused with its own reason: nothing is ordered or paid for again.
          const posts = fake.posts.length;
          const again = await share(where, asha, made.assetId);
          expect(await stateOf(where, asha, again)).toEqual({ state: 'failed' });
          expect(unwrap(await requestReel(where, asha, failing))).toMatchObject({
            result: 'refused',
            reason: 'failed_today',
          });
          expect(unwrap(await requestReel(where, asha, again))).toMatchObject({
            result: 'refused',
            reason: 'failed_today',
          });
          await feed()();
          expect(fake.posts.length).toBe(posts);
          // The job that was paid for used one of the person's two places today: one more is allowed, and the third is not.
          const second = await share(where, asha, (await scroll()).assetId);
          expect(await asked(where, asha, second)).toMatchObject({ result: 'queued' });
          const third = await share(where, asha, (await scroll()).assetId);
          expect(unwrap(await requestReel(where, asha, third))).toMatchObject({
            result: 'refused',
            reason: 'person_limit',
            limit: 2,
          });
        },
      );

      it('may be asked for again on the next UTC day, and is ordered again then', async () => {
        const where = await room(1);
        const [asha] = where.people as [Friend];
        const { made, messageId: failing } = await failsAfterTheEngineRan(where, asha, 'job_failed');
        expect(unwrap(await requestReel(where, asha, failing))).toMatchObject({ reason: 'failed_today' });

        clock.now = new Date(clock.now.getTime() + 24 * 3_600_000);
        expect(await stateOf(where, asha, failing)).toEqual({ state: 'can_ask' });
        expect(await asked(where, asha, failing)).toMatchObject({ result: 'queued' });
        const posts = fake.posts.length;
        await feedTomorrow()();
        expect(fake.posts.length).toBe(posts + 1);
        expect(await requestRows()).toMatchObject([{ state: 'failed' }, { state: 'making', recipe_key: made.key }]);
      });

      it('counts against the room’s and the world’s limits as a made Reel does', async () => {
        const tight = await roomWorld(database, clock, {
          reel: { enabled: true, personDailyCap: 5, roomDailyCap: 1, worldDailyCap: 1 },
        });
        worlds.push(tight);
        const here = await room(2, tight);
        const there = await room(1, tight);
        const made = await scroll();
        const messageId = await share(here, here.people[0]!, made.assetId, tight);
        unwrap(await requestReel(here, here.people[0]!, messageId, randomUUID(), tight));
        await tight.reelFeed(orders())();
        fake.finish([...fake.jobs.values()].at(-1)!.id, { failed: true });
        await tight.reelFeed(orders())();
        expect(await requestRows()).toMatchObject([{ state: 'failed', engine_ran: true }]);

        const nextHere = await share(here, here.people[1]!, (await scroll()).assetId, tight);
        expect(unwrap(await requestReel(here, here.people[1]!, nextHere, randomUUID(), tight))).toMatchObject({
          result: 'refused',
          reason: 'room_limit',
          limit: 1,
        });
        const nextThere = await share(there, there.people[0]!, (await scroll()).assetId, tight);
        expect(unwrap(await requestReel(there, there.people[0]!, nextThere, randomUUID(), tight))).toMatchObject({
          result: 'refused',
          reason: 'world_limit',
          limit: 1,
        });
      });

      it('is refused, with nothing sent, when the operator’s own order for the recipe ended that way today', async () => {
        const where = await room(1);
        const [asha] = where.people as [Friend];
        const made = await scroll();
        expect(await operator().order({ recipeKey: made.key })).toMatchObject({ kind: 'accepted' });
        fake.finish([...fake.jobs.values()].at(-1)!.id, { failed: true });
        await operator().follow({ recipeKey: made.key });
        const posts = fake.posts.length;

        const messageId = await share(where, asha, made.assetId);
        expect(await asked(where, asha, messageId)).toMatchObject({ result: 'queued' });
        await feed()();
        expect(fake.posts.length).toBe(posts);
        // Nothing of this person's was used: the request ends refused, with the words of a failure that used nothing.
        expect(await requestRows()).toMatchObject([{ state: 'refused', engine_ran: false }]);
        expect(await cardsOf(where, asha)).toMatchObject([{ card: { state: 'failed', engineRan: false } }]);
      });
    });

    it('says nothing was used up, counts nothing and lets the person ask again when the job never reached the engine', async () => {
      const where = await room(1);
      const [asha] = where.people as [Friend];
      const first = await scroll();
      const failing = await share(where, asha, first.assetId);
      await asked(where, asha, failing);
      clock.now = new Date(clock.now.getTime() + 13 * 3_600_000);
      await feed()();
      expect(await requestRows()).toMatchObject([{ state: 'failed', engine_ran: false }]);
      expect(await cardsOf(where, asha)).toMatchObject([{ card: { state: 'failed', engineRan: false } }]);
      // The card under the Scroll is the button again: a new ask would be accepted.
      expect(await stateOf(where, asha, failing)).toEqual({ state: 'can_ask' });
      // Nothing was used up: the person may still ask for their full day, the failed Scroll included.
      const second = await share(where, asha, (await scroll()).assetId);
      expect(await asked(where, asha, second)).toMatchObject({ result: 'queued' });
      expect(await asked(where, asha, failing)).toMatchObject({ result: 'queued' });
      expect(unwrap(await requestReel(where, asha, await share(where, asha, (await scroll()).assetId)))).toMatchObject({
        result: 'refused',
        reason: 'person_limit',
        limit: 2,
      });
    });

    it('ends a request the engine’s own rules refuse as refused, with a failure card, without sending anything', async () => {
      const where = await room(1);
      const [asha] = where.people as [Friend];
      const made = await scroll();
      const messageId = await share(where, asha, made.assetId);
      await asked(where, asha, messageId);
      // Before the order, the Scroll was corrected and now has too few facts for a Reel.
      await setTwinClaims(
        db(),
        { assetId: made.assetId, revision: 1, unit: made.recipe.explanationUnitId },
        claimsOf(2),
      );
      await feed()();
      expect(posted()).toBe(0);
      expect(await requestRows()).toMatchObject([{ state: 'refused' }]);
      expect(await cardsOf(where, asha)).toMatchObject([{ card: { state: 'failed' } }]);
      // A refused request counts for nothing.
      const second = await share(where, asha, (await scroll()).assetId);
      expect(await asked(where, asha, second)).toMatchObject({ result: 'queued' });
    });

    it('makes one order for one recipe asked for by two rooms within a minute, and both rooms get the Reel', async () => {
      const one = await room();
      const two = await room();
      const made = await scroll();
      const inOne = await share(one, one.people[0]!, made.assetId);
      const inTwo = await share(two, two.people[0]!, made.assetId);
      expect(await asked(one, one.people[0]!, inOne)).toMatchObject({ result: 'queued', ahead: 0 });
      clock.now = new Date(clock.now.getTime() + 30_000);
      expect(await asked(two, two.people[0]!, inTwo)).toMatchObject({ result: 'queued', ahead: 0 });
      expect(await requestRows()).toMatchObject([{ joined: false }, { joined: true }]);

      await feed()();
      expect(posted()).toBe(1);
      expect(await requestRows()).toMatchObject([{ state: 'making' }, { state: 'making' }]);
      expect(await stateOf(two, two.people[0]!, inTwo)).toEqual({ state: 'making' });
      finishNewestJob();
      await feed()();
      expect(await cardsOf(one, one.people[0]!)).toHaveLength(1);
      expect(await cardsOf(two, two.people[0]!)).toHaveLength(1);
      expect(await requestRows()).toMatchObject([{ state: 'ready' }, { state: 'ready' }]);
      expect(posted()).toBe(1);
    });

    it('joins an ask for a recipe the engine is already making, and says how many are ahead of a queued one', async () => {
      const one = await room();
      const two = await room();
      const first = await scroll();
      const second = await scroll();
      const a = await share(one, one.people[0]!, first.assetId);
      const b = await share(two, two.people[0]!, second.assetId);
      await asked(one, one.people[0]!, a);
      await feed()();
      clock.now = new Date(clock.now.getTime() + 5_000);
      // The first is being made; the second queues behind it.
      expect(await asked(two, two.people[0]!, b)).toMatchObject({ result: 'queued', ahead: 1 });
      expect(await stateOf(two, two.people[0]!, b)).toEqual({ state: 'queued', ahead: 1 });
      // A second room asks for the first recipe while it is made: it joins, and shows the same progress.
      const c = await share(two, two.people[1]!, first.assetId);
      await asked(two, two.people[1]!, c);
      expect(await stateOf(two, two.people[1]!, c)).toEqual({ state: 'making' });
      expect(await requestRows()).toMatchObject([
        { recipe_key: first.key, state: 'making', joined: false },
        { recipe_key: second.key, state: 'queued' },
        { recipe_key: first.key, state: 'making', joined: true },
      ]);
    });

    it('gives up on a request that has waited in the queue longer than the world will, with a failure card and nothing counted', async () => {
      const where = await room(1);
      const [asha] = where.people as [Friend];
      const made = await scroll();
      const messageId = await share(where, asha, made.assetId);
      await asked(where, asha, messageId);
      clock.now = new Date(clock.now.getTime() + 13 * 3_600_000);
      await feed()();
      expect(await requestRows()).toMatchObject([{ state: 'failed' }]);
      expect(await cardsOf(where, asha)).toMatchObject([{ card: { state: 'failed' } }]);
      expect(posted()).toBe(0);
    });

    it('leaves the people who asked out of the card when they left, and posts the Reel all the same', async () => {
      const where = await room(3);
      const [asha, ravi, mina] = where.people as [Friend, Friend, Friend];
      const made = await scroll();
      const messageId = await share(where, asha, made.assetId);
      await asked(where, ravi, messageId);
      await feed()();
      unwrap(await world.rooms.leave(ravi.authority, { version, commandId: randomUUID(), roomId: where.roomId }));
      finishNewestJob();
      await feed()();
      const cards = await cardsOf(where, mina);
      expect(cards).toHaveLength(1);
      expect(cards[0]).toMatchObject({ card: { state: 'ready' } });
      expect(cards[0]).not.toHaveProperty('askedBy');
    });
  });

  describe('the limits of a UTC day', () => {
    it('refuses a person’s third ask, a room’s fourth and the world’s last, each with its own word', async () => {
      const tight = await roomWorld(database, clock, {
        reel: { enabled: true, personDailyCap: 2, roomDailyCap: 3, worldDailyCap: 5 },
      });
      worlds.push(tight);
      const here = await room(4, tight);
      const [asha, ravi, mina, kofi] = here.people as [Friend, Friend, Friend, Friend];
      const ask = async (who: Friend) => {
        const messageId = await share(here, who, (await scroll()).assetId, tight);
        return unwrap(await requestReel(here, who, messageId, randomUUID(), tight));
      };
      expect(await ask(asha)).toMatchObject({ result: 'queued' });
      expect(await ask(asha)).toMatchObject({ result: 'queued' });
      expect(await ask(asha)).toMatchObject({ result: 'refused', reason: 'person_limit', limit: 2 });
      expect(await ask(ravi)).toMatchObject({ result: 'queued' });
      // The room has asked three times today.
      expect(await ask(mina)).toMatchObject({ result: 'refused', reason: 'room_limit', limit: 3 });
      // Another room: the world has had three so far and has two places left.
      const there = await room(3, tight);
      const ask2 = async (who: Friend) => {
        const messageId = await share(there, who, (await scroll()).assetId, tight);
        return unwrap(await requestReel(there, who, messageId, randomUUID(), tight));
      };
      expect(await ask2(there.people[0]!)).toMatchObject({ result: 'queued' });
      expect(await ask2(there.people[1]!)).toMatchObject({ result: 'queued' });
      expect(await ask2(there.people[2]!)).toMatchObject({ result: 'refused', reason: 'world_limit', limit: 5 });
      expect(kofi).toBeDefined();
      // A refusal writes no request.
      expect(await requestRows()).toHaveLength(5);
    });

    it('does not count a joined ask against the world, only against the person and the room', async () => {
      const tight = await roomWorld(database, clock, {
        reel: { enabled: true, personDailyCap: 5, roomDailyCap: 5, worldDailyCap: 1 },
      });
      worlds.push(tight);
      const one = await room(1, tight);
      const two = await room(1, tight);
      const three = await room(1, tight);
      const made = await scroll();
      const other = await scroll();
      const inOne = await share(one, one.people[0]!, made.assetId, tight);
      const inTwo = await share(two, two.people[0]!, made.assetId, tight);
      const inThree = await share(three, three.people[0]!, other.assetId, tight);
      expect(unwrap(await requestReel(one, one.people[0]!, inOne, randomUUID(), tight))).toMatchObject({
        result: 'queued',
      });
      // The world has used its one place; the same recipe still joins, a different one is turned away.
      expect(unwrap(await requestReel(two, two.people[0]!, inTwo, randomUUID(), tight))).toMatchObject({
        result: 'queued',
      });
      expect(unwrap(await requestReel(three, three.people[0]!, inThree, randomUUID(), tight))).toMatchObject({
        result: 'refused',
        reason: 'world_limit',
        limit: 1,
      });
    });

    it('lets only one of two asks that reach the last place at the same moment through, in two rooms at once', async () => {
      const tight = await roomWorld(database, clock, {
        reel: { enabled: true, personDailyCap: 5, roomDailyCap: 5, worldDailyCap: 1 },
      });
      worlds.push(tight);
      const one = await room(1, tight);
      const two = await room(1, tight);
      const inOne = await share(one, one.people[0]!, (await scroll()).assetId, tight);
      const inTwo = await share(two, two.people[0]!, (await scroll()).assetId, tight);
      const answers = await Promise.all([
        requestReel(one, one.people[0]!, inOne, randomUUID(), tight),
        requestReel(two, two.people[0]!, inTwo, randomUUID(), tight),
      ]);
      const results = answers.map((answer) => unwrap(answer).result).sort();
      expect(results).toEqual(['queued', 'refused']);
      expect(await requestRows()).toHaveLength(1);
    });

    it('starts again at UTC midnight, not at the person’s own midnight', async () => {
      const where = await room(1);
      const [asha] = where.people as [Friend];
      clock.now = new Date('2026-12-12T23:59:30Z');
      const ask = async () => {
        const messageId = await share(where, asha, (await scroll()).assetId);
        return unwrap(await requestReel(where, asha, messageId));
      };
      expect(await ask()).toMatchObject({ result: 'queued' });
      expect(await ask()).toMatchObject({ result: 'queued' });
      expect(await ask()).toMatchObject({ result: 'refused', reason: 'person_limit', limit: 2 });
      clock.now = new Date('2026-12-13T00:00:10Z');
      expect(await ask()).toMatchObject({ result: 'queued' });
      expect(await ask()).toMatchObject({ result: 'queued' });
      expect(await ask()).toMatchObject({ result: 'refused', reason: 'person_limit' });
    });
  });

  describe('what may be asked for', () => {
    it('shows no button for a Scroll with no recipe, and refuses a forged ask as unavailable, in a member’s own words', async () => {
      const where = await room(2);
      const [asha, ravi] = where.people as [Friend, Friend];
      const noRecipe = await libraryScroll(db(), 'An editorial Scroll with no recipe');
      const messageId = await share(where, asha, noRecipe);
      expect(await stateOf(where, ravi, messageId)).toBeUndefined();
      expect(await requestReel(where, ravi, messageId)).toEqual({ kind: 'refused', code: 'unavailable' });

      // A Reel card, a text message and a message that is not in the discussion are not Scrolls to make a Reel of.
      const text = unwrap(
        await world.rooms.send(asha.authority, {
          version,
          commandId: randomUUID(),
          roomId: where.roomId,
          discussionId: where.discussionId,
          body: { kind: 'text', text: 'nothing to see' },
        }),
      ).messageId;
      expect(await requestReel(where, ravi, text)).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(await requestReel(where, ravi, randomUUID())).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(await requestRows()).toEqual([]);
    });

    it('shows no button, and refuses, when a Scroll has too few facts for a Reel', async () => {
      const where = await room(2);
      const [asha, ravi] = where.people as [Friend, Friend];
      // Two facts: under the order's floor of three (D-519).
      const thin = await scroll(2);
      const messageId = await share(where, asha, thin.assetId);
      expect(await stateOf(where, ravi, messageId)).toBeUndefined();
      expect(await requestReel(where, ravi, messageId)).toEqual({ kind: 'refused', code: 'unavailable' });
    });

    it('shows no button, and refuses, when the Scroll was held at the review gate after it was shared', async () => {
      const where = await room(2);
      const [asha, ravi] = where.people as [Friend, Friend];
      const made = await scroll();
      const messageId = await share(where, asha, made.assetId);
      expect(await stateOf(where, ravi, messageId)).toEqual({ state: 'can_ask' });
      await sql`insert into content.revision_reviews (asset_id, revision, state) values (${made.assetId}::uuid, 1, 'held')`.execute(
        db(),
      );
      expect(await stateOf(where, ravi, messageId)).toBeUndefined();
      expect(await requestReel(where, ravi, messageId)).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(await requestRows()).toEqual([]);
      await sql`delete from content.revision_reviews where asset_id = ${made.assetId}::uuid`.execute(db());
    });

    it('refuses a person who is not in the room, one who left, and a room that is not there', async () => {
      const where = await room(2);
      const [asha] = where.people as [Friend, Friend];
      const outsider = await person();
      const made = await scroll();
      const messageId = await share(where, asha, made.assetId);
      expect(await requestReel(where, outsider, messageId)).toEqual({ kind: 'refused', code: 'unavailable' });
      expect(await requestReel({ roomId: randomUUID(), discussionId: where.discussionId }, asha, messageId)).toEqual({
        kind: 'refused',
        code: 'unavailable',
      });
      const parsed = await world.rooms.requestReel(asha.authority, { version, commandId: 'not-a-uuid' });
      expect(parsed).toEqual({ kind: 'refused', code: 'invalid_input' });
    });

    it('works in a private room as it does in an engine room', async () => {
      const maker = await person();
      const friend = await person();
      await befriend(world.friends, maker, friend);
      const roomId = await makePrivateRoom(world, maker, { friends: [friend] });
      unwrap(await joinRoom(world, friend, roomId));
      const general = (await memberView(world, maker, roomId)).general.discussionId;
      const where = { roomId, discussionId: general };
      const made = await scroll();
      const messageId = await share(where, maker, made.assetId);
      expect(await asked(where, friend, messageId)).toMatchObject({ result: 'queued', ahead: 0 });
      expect(await stateOf(where, maker, messageId)).toEqual({ state: 'queued', ahead: 0 });
    });
  });

  describe('a world without cutroom-v2', () => {
    it('refuses the ask as unavailable here, queues nothing, and says so on the card', async () => {
      const off = await roomWorld(database, clock, {});
      worlds.push(off);
      const where = await room(2, off);
      const [asha, ravi] = where.people as [Friend, Friend];
      const made = await scroll();
      const messageId = await share(where, asha, made.assetId, off);
      const message = (await viewOf(where, ravi, off)).find((entry) => entry.messageId === messageId);
      expect(message).toMatchObject({ reel: { state: 'unavailable_here' } });
      expect(unwrap(await requestReel(where, ravi, messageId, randomUUID(), off))).toMatchObject({
        result: 'refused',
        reason: 'unavailable_here',
      });
      expect(await requestRows()).toEqual([]);
      expect(off.reelFeeds).toEqual([]);
    });
  });

  describe('being asked twice, and fed twice', () => {
    it('answers a retried command with the first answer, and makes one request', async () => {
      const where = await room(1);
      const [asha] = where.people as [Friend];
      const made = await scroll();
      const messageId = await share(where, asha, made.assetId);
      const commandId = randomUUID();
      const first = unwrap(await requestReel(where, asha, messageId, commandId));
      const again = unwrap(await requestReel(where, asha, messageId, commandId));
      expect(first).toMatchObject({ result: 'queued', replayed: false });
      expect(again).toMatchObject({ result: 'queued', replayed: true, commandId });
      expect(await requestRows()).toHaveLength(1);
      // The same command with another body is refused, as every command is.
      const other = await share(where, asha, (await scroll()).assetId);
      expect(await requestReel(where, asha, other, commandId)).toEqual({ kind: 'refused', code: 'command_key_reused' });
      // Another command for the same Scroll from the same room is the same ask: nothing more is counted.
      expect(unwrap(await requestReel(where, asha, messageId))).toMatchObject({ result: 'queued' });
      expect(await requestRows()).toHaveLength(1);
    });

    it('places one order when two turns of the feed run at the same time, and posts one card when a turn runs again', async () => {
      const where = await room(1);
      const [asha] = where.people as [Friend];
      const made = await scroll();
      const messageId = await share(where, asha, made.assetId);
      await asked(where, asha, messageId);
      await Promise.all([feed()(), feed()()]);
      expect(posted()).toBe(1);
      expect(await requestRows()).toMatchObject([{ state: 'making' }]);

      finishNewestJob();
      await Promise.all([feed()(), feed()()]);
      await feed()();
      expect(await cardsOf(where, asha)).toHaveLength(1);
      expect(posted()).toBe(1);
    });
  });

  describe('a person who asked and is gone', () => {
    const erasing = (person: { authority: Parameters<ReturnType<typeof deleteAccountFor>['request']>[0] }) => {
      const deleting = deleteAccountFor(db(), boss, { eraseAccountData: eraseCurrentAccount, lockTimeoutMs: 5_000 });
      const receiptId = randomUUID();
      return deleting.request(person.authority, { receiptId }).then(async (outcome) => {
        expect(outcome.kind).toBe('accepted');
        expect(await deleting.process({ v: 1, deletionId: receiptId })).toBe('completed');
      });
    };

    /** A person created by the real operator sign-in (deletion needs the real lifecycle), with a claimed profile. */
    async function namedPerson(): Promise<Friend> {
      const one = await recordingPerson(database);
      const set = await world.friends.setProfile(one.authority, {
        version: 'sharing.v1',
        commandId: randomUUID(),
        expectedProfileRevision: 0,
        handle: `ci.${one.accountId.replaceAll('-', '').slice(0, 14)}`,
        displayName: 'Fixture person',
      });
      if (set.kind !== 'ok') throw new Error('profile refused');
      const read = await world.friends.readProfile(one.authority);
      if (read.kind !== 'ok' || read.value.status !== 'claimed') throw new Error('profile unreadable');
      return { ...one, person: read.value.person };
    }

    it('deletes the requests that never reached the engine, lets go of the rest, and still posts the Reel with no name', async () => {
      const { roomId } = await seedRoom(world);
      const leaving = await namedPerson();
      const staying = await namedPerson();
      unwrap(await joinRoom(world, leaving, roomId));
      unwrap(await joinRoom(world, staying, roomId));
      const discussionId = await startTopic(world, staying, roomId, 'A topic');
      const where = { roomId, discussionId };
      const made = await scroll();
      const waiting = await scroll();
      const inFlight = await share(where, staying, made.assetId);
      const queued = await share(where, staying, waiting.assetId);
      await asked(where, leaving, inFlight);
      await feed()();
      await asked(where, leaving, queued);
      expect(await requestRows()).toMatchObject([
        { state: 'making', account_id: leaving.accountId },
        { state: 'queued', account_id: leaving.accountId },
      ]);

      await erasing(leaving);
      // The queued one never reached the engine and goes; the one the engine holds stays, without the person.
      expect(await requestRows()).toMatchObject([{ state: 'making', account_id: null, recipe_key: made.key }]);
      finishNewestJob();
      await feed()();
      const [card] = await cardsOf(where, staying);
      expect(card).toMatchObject({ card: { state: 'ready' } });
      expect(card).not.toHaveProperty('askedBy');
      expect(JSON.stringify(await viewOf(where, staying))).not.toContain(leaving.accountId);
      expect(
        (await sql`select 1 from rooms.messages where reel_asked_by = ${leaving.accountId}::uuid`.execute(db())).rows,
      ).toEqual([]);
    });

    it('is kept by a Clear: a room asked for it, and a request holds no reading', async () => {
      const { roomId } = await seedRoom(world);
      const asker = await namedPerson();
      unwrap(await joinRoom(world, asker, roomId));
      const discussionId = await startTopic(world, asker, roomId, 'A topic');
      const where = { roomId, discussionId };
      const messageId = await share(where, asker, (await scroll()).assetId);
      await asked(where, asker, messageId);
      await clearRecordingPerson(database, boss, asker);
      expect(await requestRows()).toMatchObject([{ state: 'queued', account_id: asker.accountId }]);
    });
  });

  describe('deleting a room', () => {
    it('removes its requests with the room, and no other room’s', async () => {
      const doomed = await room(1);
      const kept = await room(1);
      const made = await scroll();
      const other = await scroll();
      await asked(doomed, doomed.people[0]!, await share(doomed, doomed.people[0]!, made.assetId));
      await asked(kept, kept.people[0]!, await share(kept, kept.people[0]!, other.assetId));
      await sql`update rooms.rooms set status = 'deleted', deleted_at = now() where room_id = ${doomed.roomId}::uuid`.execute(
        db(),
      );
      await world.purge()({ v: 1, roomId: doomed.roomId });
      expect(await requestRows()).toMatchObject([{ recipe_key: other.key }]);
    });

    it('settles a request whose room was deleted without a card, and still finishes the others', async () => {
      const doomed = await room(1);
      const kept = await room(1);
      const made = await scroll();
      await asked(doomed, doomed.people[0]!, await share(doomed, doomed.people[0]!, made.assetId));
      await asked(kept, kept.people[0]!, await share(kept, kept.people[0]!, made.assetId));
      await sql`update rooms.rooms set status = 'deleted', deleted_at = now() where room_id = ${doomed.roomId}::uuid`.execute(
        db(),
      );
      await feed()();
      finishNewestJob();
      await feed()();
      expect(await cardsOf(kept, kept.people[0]!)).toHaveLength(1);
      expect(
        (
          await sql`select 1 from rooms.messages m join rooms.discussions d on d.discussion_id = m.discussion_id
            where d.room_id = ${doomed.roomId}::uuid and m.author_kind = 'system'`.execute(db())
        ).rows,
      ).toEqual([]);
      expect(await requestRows()).toMatchObject([{ state: 'ready' }, { state: 'ready' }]);
    });
  });

  describe('an attempt nobody follows', () => {
    /** The Reel cards the queue has posted anywhere in the world. */
    const cardCount = async () =>
      Number(
        (
          await sql<{ n: string }>`select count(*)::text as n from rooms.messages where author_kind = 'system'`.execute(
            db(),
          )
        ).rows[0]!.n,
      );
    /** Whether the library now holds a Reel of this Scroll: asking for it is the free path. */
    async function libraryNowHolds(made: Awaited<ReturnType<typeof scroll>>) {
      const where = await room(1);
      const messageId = await share(where, where.people[0]!, made.assetId);
      return (await asked(where, where.people[0]!, messageId)).result === 'posted';
    }

    it('follows it when its room was deleted while it was made, publishes the Reel, posts no card, and lets another recipe go', async () => {
      const doomed = await room(1);
      const kept = await room(1);
      const made = await scroll();
      const later = await scroll();
      await asked(doomed, doomed.people[0]!, await share(doomed, doomed.people[0]!, made.assetId));
      await feed()();
      expect(await requestRows()).toMatchObject([{ state: 'making' }]);

      await sql`update rooms.rooms set status = 'deleted', deleted_at = now() where room_id = ${doomed.roomId}::uuid`.execute(
        db(),
      );
      await world.purge()({ v: 1, roomId: doomed.roomId });
      // The request is not deleted while its job is open: it loses its room and keeps its place in the day's count.
      const unlinked = await requestRows();
      expect(unlinked).toMatchObject([{ state: 'making', room_id: null, account_id: doomed.people[0]!.accountId }]);
      expect(unlinked[0]!.attempt_id).not.toBeNull();
      // A job still being made keeps the engine: another recipe waits.
      await asked(kept, kept.people[0]!, await share(kept, kept.people[0]!, later.assetId));
      const posts = fake.posts.length;
      await feed()();
      expect(fake.posts.length).toBe(posts);
      expect(await requestRows()).toMatchObject([{ state: 'making' }, { state: 'queued' }]);

      const cards = await cardCount();
      finishNewestJob();
      await feed()();
      expect(await requestRows()).toMatchObject([{ state: 'ready', room_id: null }, { state: 'making' }]);
      expect(await cardCount()).toBe(cards);
      expect(await libraryNowHolds(made)).toBe(true);
      // The next recipe was ordered in the same turn, the engine being free.
      expect(fake.posts.length).toBe(posts + 1);
    });

    it('follows it when the asker’s request was deleted between the order and its being written down, and logs it', async () => {
      const where = await room(1);
      const [asha] = where.people as [Friend];
      const made = await scroll();
      const later = await scroll();
      await asked(where, asha, await share(where, asha, made.assetId));
      const real = orders();
      // The account is erased after the order was placed and before the request was moved to making: its row is gone.
      const racing: Parameters<RoomWorld['reelFeed']>[0] = {
        ...real,
        order: async (recipeKey) => {
          const placed = await real.order(recipeKey);
          await sql`delete from rooms.reel_requests`.execute(db());
          return placed;
        },
      };
      const logEvent = vi.fn();
      await world.reelFeed(racing, logEvent)();
      expect(posted()).toBe(1);
      expect(await requestRows()).toEqual([]);
      expect(logEvent).toHaveBeenCalledWith('rooms.reel_attempt_unowned', { outcome: 'placed' });

      // Nobody holds the attempt, and the next turn still follows it: the Reel is published, and the engine is free for the next recipe.
      await asked(where, asha, await share(where, asha, later.assetId));
      await feed()();
      expect(posted()).toBe(1);
      finishNewestJob();
      await feed()();
      expect(posted()).toBe(2);
      expect(await libraryNowHolds(made)).toBe(true);
      expect(await requestRows()).toMatchObject([{ state: 'making', recipe_key: later.key }]);
    });

    it('is followed whoever ordered it: an operator’s job is ended and published by the room queue’s turn', async () => {
      const made = await scroll();
      expect(await operator().order({ recipeKey: made.key })).toMatchObject({ kind: 'accepted' });
      finishNewestJob();
      await feed()();
      expect(await libraryNowHolds(made)).toBe(true);
    });

    it('is not given up on while it runs, however long: the request stays making and is logged slow, then ends with its card', async () => {
      const where = await room(1);
      const [asha] = where.people as [Friend];
      const made = await scroll();
      const messageId = await share(where, asha, made.assetId);
      await asked(where, asha, messageId);
      await feed()();
      clock.now = new Date(clock.now.getTime() + 4 * 3_600_000);
      const logEvent = vi.fn();
      await world.reelFeed(orders(), logEvent)();
      expect(await requestRows()).toMatchObject([{ state: 'making' }]);
      expect(await cardsOf(where, asha)).toEqual([]);
      expect(logEvent).toHaveBeenCalledWith('rooms.reel_attempt_slow', { outcome: 'running' });

      finishNewestJob();
      await feed()();
      expect(await cardsOf(where, asha)).toMatchObject([{ card: { state: 'ready' } }]);
      expect(await requestRows()).toMatchObject([{ state: 'ready' }]);
    });

    it('is followed to its end with the world’s switch off, and nothing more is ordered', async () => {
      const where = await room(2);
      const [asha, ravi] = where.people as [Friend, Friend];
      const made = await scroll();
      const later = await scroll();
      await asked(where, asha, await share(where, asha, made.assetId));
      await feed()();
      await asked(where, ravi, await share(where, ravi, later.assetId));
      finishNewestJob();
      const posts = fake.posts.length;
      await world.reelFeed(orders())({ mayOrder: false });
      expect(await cardsOf(where, asha)).toMatchObject([{ card: { state: 'ready' } }]);
      expect(await requestRows()).toMatchObject([{ state: 'ready' }, { state: 'queued' }]);
      expect(fake.posts.length).toBe(posts);
      // The switch back on: the waiting recipe is ordered.
      await feed()();
      expect(fake.posts.length).toBe(posts + 1);
    });
  });

  it('reads back in a discussion view as a closed set of states', async () => {
    const where = await room(1);
    const [asha] = where.people as [Friend];
    const made = await scroll();
    const messageId = await share(where, asha, made.assetId);
    const messages = await readDiscussion(world, asha, where.roomId, where.discussionId);
    if (messages.status !== 'ready') throw new Error('expected ready');
    const states = new Set(['can_ask', 'unavailable_here', 'queued', 'making', 'ready', 'failed']);
    for (const message of messages.messages)
      if (message.status === 'available' && message.reel !== undefined)
        expect(states.has(message.reel.state)).toBe(true);
    expect(messages.messages.find((message) => message.messageId === messageId)).toMatchObject({
      reel: { state: 'can_ask' },
    });
  });

  it('says nothing of a Reel on a card to a person without Reels (D-522)', async () => {
    const where = await room(2);
    const [asha, ravi] = where.people as [Friend, Friend];
    const messageId = await share(where, asha, (await scroll()).assetId);
    const cardFor = async (person: Friend) => {
      const read = await readDiscussion(world, person, where.roomId, where.discussionId);
      if (read.status !== 'ready') throw new Error('expected ready');
      return read.messages.find((message) => message.messageId === messageId);
    };
    await giveOnlyTo(world.db, ['reels'], [asha]);
    try {
      expect(await cardFor(asha)).toHaveProperty('reel');
      expect(await cardFor(ravi)).toMatchObject({ status: 'available' });
      expect(await cardFor(ravi)).not.toHaveProperty('reel');
    } finally {
      await giveToEverybody(world.db, ['reels']);
    }
  });
});
