/**
 * People and residents together in a room's Feed (v3 R-8b, second part; D-275 to D-279) over real PostgreSQL, with library assets
 * admitted through the real import use case and the real reasoning harness over a CI fixture model (never provider output). A
 * resident's profile and the live strip above General are read from rows that exist; a resident joins a member's post only through the room's own router, within its caps and ledger; an
 * idle room makes no call.
 */
import { randomUUID } from 'node:crypto';
import { sql } from 'kysely';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { fixtureModel } from '../support/fixture-model.js';
import type { FixtureScenario } from '../support/fixture-model-port.js';
import {
  assetLink,
  feedHeartbeat,
  find,
  libraryReel,
  libraryScroll,
  postFind,
  readFeed,
  sourceLink,
  votePost,
} from '../support/rooms-feed.js';
import {
  hideMessage,
  joined,
  makeModerator,
  memberView,
  readDiscussion,
  roomScope,
  roomWorld,
  say,
  seedRoom,
  setPreferences,
  setPresence,
  unwrap,
  type RoomWorld,
} from '../support/rooms.js';
import { friendCommand, type Friend } from '../support/talk.js';

const HOUR = 3_600_000;
const MINUTE = 60_000;
const START = new Date('2026-11-01T07:59:00Z');
const CLAIM = "so we've proven it, the Moon causes the tides alone";
const pushesBack: FixtureScenario = {
  kind: 'success',
  text: JSON.stringify({
    kind: 'assumption',
    text: 'Does that assume the Moon is the only thing pulling on the oceans?',
    cites: ['e1'],
  }),
};

describe('people and residents in the Feed (real PostgreSQL, CI fixture model)', () => {
  let database: TestDatabase<Database>;
  let world: RoomWorld;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('rooms_people');
    world = await roomWorld(database, { now: START }, { residentsEnabled: true });
  });
  afterAll(async () => {
    await world.close();
    await database.drop();
  });
  beforeEach(async () => {
    await database.db.updateTable('content.assets').set({ status: 'withdrawn' }).execute();
    await database.db.updateTable('rooms.rooms').set({ status: 'closed' }).execute();
    world.clock.now = START;
  });

  const scene = async (members = 3) => {
    const { roomId, slug } = await seedRoom(world);
    const people = await joined(world, roomId, members);
    return { roomId, slug, people };
  };
  const at = (milliseconds: number) => {
    world.clock.now = new Date(START.getTime() + milliseconds);
  };
  const posted = async (
    author: Friend,
    roomId: string,
    link: Parameters<typeof postFind>[3]['link'],
    title = 'A post',
  ) => unwrap(await postFind(world, author, roomId, { link, title })).discussionId;
  /** The ledger's rows: the whole file's, or one room's (the table is shared by every test of the file). */
  const turnCount = async (roomId?: string) =>
    Number(
      (
        await (
          roomId === undefined
            ? sql<{ n: string }>`select count(*)::text as n from rooms.ai_turns`
            : sql<{ n: string }>`select count(*)::text as n from rooms.ai_turns where room_id = ${roomId}::uuid`
        ).execute(world.db)
      ).rows[0]!.n,
    );
  const live = async (reader: Friend, roomId: string) => (await memberView(world, reader, roomId)).live;

  describe('an introduction from before the command went', () => {
    /** The rows the removed command used to make, written directly: an `intro` discussion with the resident's one message. */
    async function storedIntro(roomId: string, startedBy: Friend) {
      const discussionId = randomUUID();
      const now = world.clock.now;
      await world.db
        .insertInto('rooms.discussions')
        .values({
          discussion_id: discussionId,
          room_id: roomId,
          kind: 'intro',
          title: 'Meet Nova',
          intro_inhabitant: 'explainer',
          started_by_account_id: startedBy.accountId,
          last_sequence: 1,
          last_change_sequence: 1,
          last_activity_at: now,
          created_at: now,
        })
        .execute();
      await world.db
        .insertInto('rooms.messages')
        .values({
          discussion_id: discussionId,
          sequence: 1,
          change_sequence: 1,
          message_id: randomUUID(),
          author_kind: 'ai',
          inhabitant: 'explainer',
          ai_kind: 'explanation',
          body_text: "Hi, I'm Nova. I say what I do once.",
          recorded_at: now,
        })
        .execute();
      return discussionId;
    }

    it('has no command: a moderator cannot have a resident introduce itself', () => {
      expect('introduceResident' in world.rooms).toBe(false);
    });

    it('is listed nowhere: not in the Feed for any AI level, not in the live strip, not among the topics', async () => {
      const { roomId, slug, people } = await scene(4);
      const [moderator, lively, quieter, off] = people as [Friend, Friend, Friend, Friend];
      await makeModerator(world, slug, moderator);
      const discussionId = await storedIntro(roomId, moderator);
      unwrap(await setPreferences(world, quieter, roomId, { aiLevel: 'quieter' }));
      unwrap(await setPreferences(world, off, roomId, { aiLevel: 'off' }));
      for (const reader of [lively, quieter, off]) {
        expect((await readFeed(world, reader, roomId)).posts).toEqual([]);
        expect(await live(reader, roomId)).toBeUndefined();
        expect((await memberView(world, reader, roomId)).discussions.map((entry) => entry.discussionId)).not.toContain(
          discussionId,
        );
      }
    });
  });

  describe('a resident’s profile', () => {
    it('is the product’s words and the room’s ledger: made by KnowScroll, its interests, when the room began, and nothing it has not done', async () => {
      const { roomId, people } = await scene(2);
      const [asha] = people as [Friend];
      const { profiles, residents } = await readFeed(world, asha, roomId);
      expect(profiles.map((profile) => profile.inhabitant)).toEqual(residents.map((resident) => resident.inhabitant));
      for (const profile of profiles) {
        expect(profile).toMatchObject({ madeBy: 'KnowScroll', recent: [] });
        expect(profile.caresAbout.length).toBeGreaterThan(0);
        expect(profile).not.toHaveProperty('lastAt');
        expect(profile).not.toHaveProperty('nextAfter');
      }
      const room = await world.db
        .selectFrom('rooms.rooms')
        .select('created_at')
        .where('room_id', '=', roomId)
        .executeTakeFirstOrThrow();
      expect(new Date(profiles[0]!.roomSince).getTime()).toBe(new Date(room.created_at).getTime());
    });

    it('says when a resident last spoke and, only while it is still ahead, when it may post next; and lists its newest finds', async () => {
      await libraryScroll(world.db, 'A Scroll for a profile', 10);
      const { roomId, slug, people } = await scene(2);
      const [asha] = people as [Friend];
      const { look } = feedHeartbeat(world, () => find());
      expect((await look(slug)).find).toMatchObject({ kind: 'posted' });
      const nova = async () =>
        (await readFeed(world, asha, roomId)).profiles.find((profile) => profile.inhabitant === 'explainer')!;
      const first = await nova();
      expect(first.lastAt).toBe(START.toISOString());
      expect(first.nextAfter).toBe(new Date(START.getTime() + 6 * HOUR).toISOString());
      expect(first.recent).toHaveLength(1);
      expect(typeof first.recent[0]?.title).toBe('string');
      const feed = await readFeed(world, asha, roomId);
      expect(feed.profiles.find((profile) => profile.inhabitant === 'skeptic')).not.toHaveProperty('lastAt');
      // Seven hours on, the rest is over: the profile promises nothing.
      at(7 * HOUR);
      const later = await nova();
      expect(later.lastAt).toBe(START.toISOString());
      expect(later).not.toHaveProperty('nextAfter');
    });

    it('tells a reader whose AI is Off nothing of what a resident posted or when it will, and keeps who made it and what it cares about', async () => {
      await libraryScroll(world.db, 'A Scroll an Off reader is not told of', 10);
      const { roomId, slug, people } = await scene(2);
      const [asha, ravi] = people as [Friend, Friend];
      const { look } = feedHeartbeat(world, () => find());
      expect((await look(slug)).find).toMatchObject({ kind: 'posted' });
      unwrap(await setPreferences(world, asha, roomId, { aiLevel: 'off' }));
      const profileFor = async (reader: Friend) =>
        (await readFeed(world, reader, roomId)).profiles.find((entry) => entry.inhabitant === 'explainer')!;
      const lively = await profileFor(ravi);
      expect(lively.recent).toHaveLength(1);
      expect(lively).toHaveProperty('lastAt');
      expect(lively).toHaveProperty('nextAfter');
      const off = await profileFor(asha);
      expect(off).toMatchObject({ madeBy: 'KnowScroll', recent: [] });
      expect(off.caresAbout.length).toBeGreaterThan(0);
      expect(off).not.toHaveProperty('lastAt');
      expect(off).not.toHaveProperty('nextAfter');
      expect(JSON.stringify(await readFeed(world, asha, roomId))).not.toContain(lively.recent[0]!.messageId);
    });

    it('does not count a rewrite of the room’s memory as the resident speaking', async () => {
      const { roomId, people } = await scene(2);
      const [asha] = people as [Friend];
      const skeptic = async () =>
        (await readFeed(world, asha, roomId)).profiles.find((entry) => entry.inhabitant === 'skeptic')!;
      await sql`insert into rooms.ai_turns (turn_id, room_id, inhabitant, trigger, state, decided_by, created_at, settled_at, dispatched, role_version, prompt_version, model)
        values (${randomUUID()}::uuid, ${roomId}::uuid, 'skeptic', 'memory_refresh', 'completed', 'caps_clear', ${START}, ${START}, true, 'memory.1', 'p', 'm')`.execute(
        world.db,
      );
      expect(await skeptic()).not.toHaveProperty('lastAt');
    });

    it('carries the first message of a find, so it can be reported', async () => {
      await libraryScroll(world.db, 'A Scroll to report', 10);
      const { roomId, slug, people } = await scene(2);
      const [asha] = people as [Friend];
      const { look } = feedHeartbeat(world, () => find());
      await look(slug);
      const profile = (await readFeed(world, asha, roomId)).profiles.find((entry) => entry.inhabitant === 'explainer')!;
      const messageId = profile.recent[0]!.messageId;
      const view = await readDiscussion(world, asha, roomId, profile.recent[0]!.discussionId);
      if (view.status !== 'ready') throw new Error('expected ready');
      expect(view.messages[0]!.messageId).toBe(messageId);
    });
  });

  describe('the live strip above General', () => {
    it('says nothing in a room where nothing has been posted, however long it is open', async () => {
      const { roomId, people } = await scene(2);
      const [asha] = people as [Friend];
      expect(await live(asha, roomId)).toBeUndefined();
      at(30 * HOUR);
      expect(await live(asha, roomId)).toBeUndefined();
    });

    it('tells who posted and who replied, newest first, from the rows that exist, and nothing else about anyone', async () => {
      const reel = await libraryReel(world.db, 'A Reel for the strip');
      const { roomId, people } = await scene(3);
      const [asha, ravi] = people as [Friend, Friend];
      const post = await posted(asha, roomId, assetLink(reel));
      at(20 * MINUTE);
      unwrap(await say(world, ravi, roomId, post, 'Which arc is the far one?'));
      at(25 * MINUTE);
      const strip = (await live(ravi, roomId))!;
      expect(strip.map((event) => [event.kind, event.by.kind, event.discussionId])).toEqual([
        ['replied', 'person', post],
        ['posted', 'person', post],
      ]);
      expect(strip[0]).toMatchObject({
        at: new Date(START.getTime() + 20 * MINUTE).toISOString(),
        by: { person: { personId: ravi.person.personId }, you: true },
      });
      expect(strip[1]).toMatchObject({ by: { person: { personId: asha.person.personId }, you: false } });
      for (const event of strip) expect(Object.keys(event).sort()).toEqual(['at', 'by', 'discussionId', 'kind']);
      expect(JSON.stringify(strip)).not.toMatch(/online|here now|count|total|watch|read/i);
    });

    it('names a resident that posted, shows at most three, and drops what is a day old', async () => {
      await libraryScroll(world.db, 'A Scroll a resident finds', 10);
      const reels = [
        await libraryReel(world.db, 'One', 300),
        await libraryReel(world.db, 'Two', 200),
        await libraryReel(world.db, 'Three', 100),
      ];
      const { roomId, slug, people } = await scene(4);
      const [asha, ravi, kenji, lena] = people as [Friend, Friend, Friend, Friend];
      await posted(asha, roomId, assetLink(reels[0]!));
      at(HOUR);
      await posted(ravi, roomId, assetLink(reels[1]!));
      at(2 * HOUR);
      const { look } = feedHeartbeat(world, () => find());
      expect((await look(slug)).find).toMatchObject({ kind: 'posted' });
      at(3 * HOUR);
      await posted(kenji, roomId, assetLink(reels[2]!));
      const strip = (await live(lena, roomId))!;
      expect(strip).toHaveLength(3);
      expect(strip.map((event) => event.by.kind)).toEqual(['person', 'ai', 'person']);
      expect(strip[1]!.by).toMatchObject({ kind: 'ai', name: 'Nova', label: 'AI · Explainer' });
      at(30 * HOUR);
      expect(await live(lena, roomId)).toBeUndefined();
    });

    it('leaves out what a reader whose AI is Off is not told of, a person the reader blocked, and a post a moderator removed', async () => {
      await libraryScroll(world.db, 'A Scroll for the levels of the strip', 10);
      const reel = await libraryReel(world.db, 'A Reel of a blocked person', 200);
      const second = await libraryReel(world.db, 'A Reel a moderator removes', 100);
      const { roomId, slug, people } = await scene(5);
      const [moderator, asha, ravi, off, kenji] = people as [Friend, Friend, Friend, Friend, Friend];
      await makeModerator(world, slug, moderator);
      const { look } = feedHeartbeat(world, () => find());
      await look(slug);
      at(MINUTE);
      await posted(asha, roomId, assetLink(reel));
      at(2 * MINUTE);
      const removed = await posted(ravi, roomId, assetLink(second));
      unwrap(await setPreferences(world, off, roomId, { aiLevel: 'off' }));
      expect((await live(off, roomId))!.map((event) => event.by.kind)).toEqual(['person', 'person']);
      expect((await live(kenji, roomId))!.map((event) => event.by.kind)).toEqual(['person', 'person', 'ai']);
      unwrap(await friendCommand(world.friends, kenji, asha, 'block'));
      expect(
        (await live(kenji, roomId))!.every(
          (event) => event.by.kind !== 'person' || event.by.person.personId !== asha.person.personId,
        ),
      ).toBe(true);
      expect(
        (await live(ravi, roomId))!.some(
          (event) => event.by.kind === 'person' && event.by.person.personId === asha.person.personId,
        ),
      ).toBe(true);
      // A reply under the post is an event of its own, until the post it answers is removed.
      at(3 * MINUTE);
      unwrap(await say(world, kenji, roomId, removed, 'The tides are the interesting part.'));
      expect((await live(ravi, roomId))!.map((event) => event.kind)).toContain('replied');
      const view = await readDiscussion(world, moderator, roomId, removed);
      if (view.status !== 'ready') throw new Error('expected ready');
      unwrap(await hideMessage(world, moderator, roomId, removed, view.messages[0]!.messageId));
      const afterRemoval = (await live(ravi, roomId))!;
      expect(afterRemoval.map((event) => event.discussionId)).not.toContain(removed);
      expect(afterRemoval.map((event) => event.kind)).not.toContain('replied');
    });
  });

  describe('a resident joins a member’s post', () => {
    /** Three people who have each spoken, all with the room open, and the one who will post. */
    async function gathering() {
      const room = await scene(3);
      const [asha, ravi, kenji] = room.people as [Friend, Friend, Friend];
      const general = (await memberView(world, asha, room.roomId)).general.discussionId;
      for (const person of [asha, ravi, kenji]) {
        unwrap(await setPresence(world, person, room.roomId));
        unwrap(await say(world, person, room.roomId, general, 'Hello, glad to be here'));
      }
      return { ...room, asha, ravi, kenji };
    }
    const checksOf = (discussionId: string) =>
      world.castChecks.filter((check) => check.job.discussionId === discussionId);

    it('is the room’s own router deciding about the post’s words: a strong claim draws one correction, labelled, within the caps and the ledger', async () => {
      const room = await gathering();
      at(MINUTE);
      for (const person of [room.asha, room.ravi, room.kenji]) unwrap(await setPresence(world, person, room.roomId));
      const discussionId = unwrap(
        await postFind(world, room.kenji, room.roomId, { link: sourceLink('https://example.org/tides'), words: CLAIM }),
      ).discussionId;
      const [check] = checksOf(discussionId);
      expect(check!.job.trigger).toBe('overstated_claim');
      expect(check!.job.discussionId).toBe(discussionId);
      // Nothing is called until the router has looked, and the look is the residents' own pass.
      expect(await turnCount(room.roomId)).toBe(0);
      world.clock.now = new Date(check!.startAfter!.getTime());
      await world.decide()(check!.job);
      const model = fixtureModel(() => pushesBack, { label: 'rooms-people' });
      const { harness, withScope } = roomScope(world.db, model);
      await world.pass(harness, withScope)(world.castPasses.at(-1)!.job);
      expect(model.calls).toHaveLength(1);
      const turns = await world.db
        .selectFrom('rooms.ai_turns')
        .selectAll()
        .where('room_id', '=', room.roomId)
        .execute();
      expect(turns).toHaveLength(1);
      expect(turns[0]).toMatchObject({
        trigger: 'overstated_claim',
        inhabitant: 'skeptic',
        state: 'completed',
        discussion_id: discussionId,
      });
      const view = await readDiscussion(world, room.asha, room.roomId, discussionId);
      if (view.status !== 'ready') throw new Error('expected ready');
      expect(view.messages.at(-1)).toMatchObject({
        author: { kind: 'ai', name: 'Halley', label: 'AI · Skeptic' },
        trigger: 'overstated_claim',
      });
      expect((await readFeed(world, room.asha, room.roomId)).posts[0]).toMatchObject({ kind: 'post', replies: 1 });
    });

    it('makes no call, queues nothing and writes no turn for a post that is neither a question nor a strong claim, however long the room is left', async () => {
      const room = await gathering();
      at(MINUTE);
      const checks = world.castChecks.length;
      const discussionId = unwrap(
        await postFind(world, room.kenji, room.roomId, {
          link: sourceLink('https://example.org/calm'),
          words: 'A calm note about the tides.',
        }),
      ).discussionId;
      expect(world.castChecks).toHaveLength(checks);
      expect(checksOf(discussionId)).toEqual([]);
      at(40 * HOUR);
      expect(await turnCount(room.roomId)).toBe(0);
    });

    it('queues nothing where residents are off in the world: the post is made and no resident is asked', async () => {
      const quiet = await roomWorld(database, { now: START }, { residentsEnabled: false });
      try {
        const { roomId } = await seedRoom(quiet);
        const people = await joined(quiet, roomId, 3);
        const [asha] = people as [Friend];
        const accepted = unwrap(
          await postFind(quiet, asha, roomId, { link: sourceLink('https://example.org/off'), words: CLAIM }),
        );
        expect(accepted.result).toBe('posted');
        expect(quiet.castChecks).toEqual([]);
      } finally {
        await quiet.close();
      }
    });
  });

  describe('a post’s own page', () => {
    it('carries what people’s votes made of it for the reader, and says a member’s own post cannot be voted on', async () => {
      const reel = await libraryReel(world.db, 'A Reel for its page');
      const { roomId, people } = await scene(3);
      const [asha, ravi] = people as [Friend, Friend];
      const discussionId = await posted(asha, roomId, assetLink(reel));
      unwrap(await votePost(world, ravi, roomId, discussionId));
      const read = async (person: Friend) => {
        const view = await readDiscussion(world, person, roomId, discussionId);
        if (view.status !== 'ready') throw new Error('expected ready');
        return view.discussion.post;
      };
      expect(await read(ravi)).toEqual({ votes: 1, youVoted: true, canVote: true });
      expect(await read(asha)).toEqual({ votes: 1, youVoted: false, canVote: false });
      // A topic has none.
      const topic = (await memberView(world, ravi, roomId)).general.discussionId;
      const general = await readDiscussion(world, ravi, roomId, topic);
      if (general.status !== 'ready') throw new Error('expected ready');
      expect(general.discussion).not.toHaveProperty('post');
    });
  });
});
