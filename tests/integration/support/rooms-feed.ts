/** Labelled fixtures for the residents' feed and memory tests (v3 R-8): library assets, the heartbeat over a fixture model. */
import { catalogueOf } from './catalogue.js';
import { releaseOneSnapshot } from './release-one.js';
import { randomUUID } from 'node:crypto';
import { sql, type Kysely } from 'kysely';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { importEditorialScrollUseCase, makeReadLibraryFinds } from '@knowscroll/backend/modules/content/nest-providers';
import type { ReadLibraryFinds } from '@knowscroll/backend/modules/content';
import { composeFeedHeartbeat } from '@knowscroll/backend/modules/rooms/nest-providers';
import { fixtureModel } from './fixture-model.js';
import type { FixtureCall, FixtureModelPort, FixtureScenario } from './fixture-model-port.js';
import { roomScope, unwrap, type RoomWorld } from './rooms.js';
import { starterSource } from './scroll.js';
import type { Friend } from './talk.js';
import { seedReel } from './thread-fixtures.js';

/** The catalogue of the library plan (release 1, frozen), which the migrated database seeds: the topics these journeys use (the plan in code has grown past it, D-481). */
const CONCEPTS = releaseOneSnapshot().all();

const version = 'rooms.v1' as const;
export const never = new AbortController().signal;

/** The planets of the Machine learning system: an asset whose primary topic is one of them belongs to that system's rooms. */
export const PLANETS = CONCEPTS.filter((concept) => concept.parent === 'machine-learning').map((concept) => concept.id);
export const PLANET = PLANETS[0]!;

type StarterSource = {
  assetId: string;
  publication: { explanationUnitId: string };
  draft: { title: string; dek: string; sections: { blocks: { id: string; data: { spans: unknown } }[] }[] };
};

/** An authored CI fixture Scroll (the shipped starter under another identity). */
function scrollSource(assetId: string, unit: string, title: string): StarterSource {
  const source = starterSource() as unknown as StarterSource;
  source.assetId = assetId;
  source.publication.explanationUnitId = unit;
  source.draft.title = title;
  return source;
}

/** Admits a CI Scroll as a library asset of the Machine learning system, `minutesAgo` minutes old. Returns its ID. */
export async function libraryScroll(
  db: Kysely<Database>,
  title: string,
  minutesAgo = 0,
  topic = PLANET,
): Promise<string> {
  const assetId = randomUUID();
  const result = await importEditorialScrollUseCase(db)(scrollSource(assetId, `ci-feed-${assetId.slice(0, 8)}`, title));
  if (result.kind !== 'imported') throw new Error('the CI Scroll must import: ' + JSON.stringify(result));
  await underTopic(db, assetId, minutesAgo, topic);
  return assetId;
}

/** Admits a CI Reel as a library asset of the Machine learning system. Returns its ID. */
export async function libraryReel(
  db: Kysely<Database>,
  title: string,
  minutesAgo = 0,
  topic = PLANET,
): Promise<string> {
  const reel = await seedReel(db, { title });
  await underTopic(db, reel.assetId, minutesAgo, topic);
  return reel.assetId;
}

async function underTopic(db: Kysely<Database>, assetId: string, minutesAgo: number, topic: string): Promise<void> {
  await db
    .insertInto('content.encounter_topics')
    .values({ asset_id: assetId, asset_revision: 1, topic_id: topic, role: 'primary', weight: 0.8 })
    .execute();
  // Newest first is how finds are offered, so a test says how old each asset is.
  await sql`update content.assets set created_at = now() - (${minutesAgo} * interval '1 minute') where id = ${assetId}::uuid`.execute(
    db,
  );
}

export const FIND_NOTE = 'Worth a look: a short walk through how a model turns words into pieces it can count.';
export const find = (text = FIND_NOTE): FixtureScenario => ({
  kind: 'success',
  text: JSON.stringify({ kind: 'find', text }),
});
export const MEMORY_TEXT = 'People compared how models are run.\nOne question about batching is still open.';
export const memory = (text = MEMORY_TEXT): FixtureScenario => ({
  kind: 'success',
  text: JSON.stringify({ kind: 'memory', text }),
});
export const NOTHING: FixtureScenario = { kind: 'success', text: JSON.stringify({ kind: 'nothing_to_add', text: '' }) };

/** What a call asked the model, as the words of its context items: the room, the find, what is remembered, the messages. */
export function requestText(call: FixtureCall): string {
  const { user } = JSON.parse(Buffer.from(call.bytes).toString('utf8')) as { user: string };
  return user;
}

/** Whether a call is the one that writes a find's note (by the context items it carries). */
export const isFindCall = (call: FixtureCall): boolean => /<context-item ref="find"/.test(requestText(call));

/**
 * The residents' heartbeat over a fixture model: what the worker's job and the operator command build, with the clock the
 * test moves. `script` plays every call; the default answers a find call with a find and a memory call with a memory.
 */
export function feedHeartbeat(
  world: RoomWorld,
  script: (sequence: number, call: FixtureCall) => FixtureScenario | Promise<FixtureScenario> = (_sequence, call) =>
    isFindCall(call) ? find() : memory(),
  options: { readonly readFinds?: ReadLibraryFinds; readonly unstaged?: true } = {},
) {
  const model: FixtureModelPort = fixtureModel(script, { label: 'rooms-feed' });
  const { harness, withScope } = roomScope(world.db, model);
  const heartbeat = composeFeedHeartbeat({
    catalogue: catalogueOf(world.db),
    db: world.db,
    harness,
    withRoomScope: withScope,
    readFinds: options.readFinds ?? makeReadLibraryFinds(world.db),
    model: model.model,
    generation: 1,
    rates: { perMessage: 0.34, perPersonHour: 2 },
    now: () => world.clock.now,
  });
  /**
   * A find is news for a person who is in the room, and a room spends what it has earned. Unless a test says `unstaged`, every look
   * finds its room with its oldest member in it (a lease that lasts) and a day's person-hours to spend: what a test about the feed's
   * own rules is not about. The rules of presence and of the allowance are tested in rooms-residents-v6.test.ts.
   */
  const stage = async (roomId?: string) => {
    if (options.unstaged === true) return;
    const day = world.clock.now.toISOString().slice(0, 10);
    await sql`
      insert into rooms.room_presence (room_id, account_id, last_seen_at)
      select distinct on (member.room_id) member.room_id, member.account_id, '2100-01-01T00:00:00Z'
      from rooms.members member join rooms.rooms room on room.room_id = member.room_id
      where member.ended_at is null and room.status = 'open' and (${roomId ?? null}::uuid is null or room.room_id = ${roomId ?? null}::uuid)
      order by member.room_id, member.joined_at, member.account_id
      on conflict (room_id, account_id) do update set last_seen_at = excluded.last_seen_at`.execute(world.db);
    await sql`
      insert into rooms.room_presence_time (room_id, day, present_ms)
      select room.room_id, ${day}::date, 360000000 from rooms.rooms room
      where room.status = 'open' and (${roomId ?? null}::uuid is null or room.room_id = ${roomId ?? null}::uuid)
      on conflict (room_id) do update set
        present_ms = case when rooms.room_presence_time.day = excluded.day
          then greatest(rooms.room_presence_time.present_ms, excluded.present_ms) else excluded.present_ms end,
        day = excluded.day`.execute(world.db);
  };
  const staged = {
    ...heartbeat,
    lookAt: async (room: Parameters<typeof heartbeat.lookAt>[0], signal: AbortSignal) => {
      await stage(room.roomId);
      return heartbeat.lookAt(room, signal);
    },
    lookAtAll: async (input: Parameters<typeof heartbeat.lookAtAll>[0]) => {
      await stage();
      return heartbeat.lookAtAll(input);
    },
  };
  return {
    heartbeat: staged,
    model,
    look: async (slug: string) => staged.lookAt((await heartbeat.roomBySlug(slug))!, never),
  };
}

/** The room's feed as this person reads it, in the order they ask for (Hot, and Top over a week, when they say nothing). */
export const readFeed = async (
  world: RoomWorld,
  person: Friend,
  roomId: string,
  order: { readonly sort?: 'hot' | 'new' | 'top'; readonly window?: 'day' | 'week' | 'month' | 'all' } = {},
) => {
  const feed = unwrap(await world.rooms.feed(person.authority, { version, readId: randomUUID(), roomId, ...order }));
  if (feed.status !== 'ready') throw new Error('expected a ready feed');
  return feed;
};

/** What a member posts to the Feed: their headline and words, and one link. */
export interface PostInput {
  readonly title?: string;
  readonly words?: string;
  readonly link:
    { kind: 'content'; target: { assetId: string; assetRevision: number } } | { kind: 'source'; url: string };
}

/** A member posts a find to the Feed, under a fresh command ID. */
export const postFind = (world: RoomWorld, person: Friend, roomId: string, input: PostInput) =>
  world.rooms.postFind(person.authority, {
    version,
    commandId: randomUUID(),
    roomId,
    title: input.title ?? 'The arc at the edge',
    words: input.words ?? 'The arc near the middle is a far galaxy, stretched by the mass in front of it.',
    link: input.link,
  });

/** A link to a library asset at its first revision. */
export const assetLink = (assetId: string) => ({ kind: 'content', target: { assetId, assetRevision: 1 } }) as const;

/** A link to a source. */
export const sourceLink = (url: string) => ({ kind: 'source', url }) as const;

/** A member votes up on a post, or takes the vote back, under a fresh command ID. */
export const votePost = (world: RoomWorld, person: Friend, roomId: string, discussionId: string, voted = true) =>
  world.rooms.votePost(person.authority, { version, commandId: randomUUID(), roomId, discussionId, voted });

/** The room's ledger rows of residents' own finds and memory refreshes, oldest first. */
export const feedTurns = (db: Kysely<Database>, roomId: string) =>
  db
    .selectFrom('rooms.ai_turns')
    .selectAll()
    .where('room_id', '=', roomId)
    .where('trigger', 'in', ['feed_find', 'memory_refresh'])
    .orderBy('created_at')
    .execute();

export const memoryRow = (db: Kysely<Database>, roomId: string) =>
  db.selectFrom('rooms.room_memory').selectAll().where('room_id', '=', roomId).executeTakeFirst();
