/**
 * What Rooms tells the matchmaker of a person's engine rooms (Rooms v6 PR 7), over real PostgreSQL: a count of the ones they are in and
 * the topics of the ones they are in, left or were removed from. Nothing else of a room is in the answer, and a deleted room is nothing.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeWithPersonalScope, type Database } from '@knowscroll/backend/infrastructure/postgres';
import { readEngineStanding } from '@knowscroll/backend/modules/rooms/nest-providers';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { matchmakerWorld } from '../support/matchmaker.js';
import { roomWorld, type RoomWorld } from '../support/rooms.js';
import type { Friend } from '../support/talk.js';

describe('the engine standing Rooms gives the matchmaker (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let world: RoomWorld;
  let matching: ReturnType<typeof matchmakerWorld>;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('rooms_engine_standing');
    world = await roomWorld(database);
    matching = matchmakerWorld(database, world.friends, world.clock);
  });
  afterAll(async () => {
    await world.close();
    await database.drop();
  });

  const standingOf = async (person: Friend) => {
    const withScope = makeWithPersonalScope(database.db, { lockTimeoutMs: 5000 });
    const entered = await withScope(person.authority, (scope) => readEngineStanding(scope, person.accountId));
    if (entered.kind !== 'entered') throw new Error('CI scope refused');
    return entered.value;
  };

  it('counts the engine rooms a person is in now and names the topic of each they are in, left or were removed from, once', async () => {
    const person = await matching.reader({ optedIn: false });
    const other = await matching.reader({ optedIn: false });
    await matching.engineRoom({ kind: 'planet', id: 'earth.tides' }, [{ person }, { person: other }]);
    await matching.engineRoom({ kind: 'system', id: 'space' }, [{ person, ended: 'left' }]);
    await matching.engineRoom({ kind: 'planet', id: 'earth.seasons' }, [{ person, ended: 'removed' }]);
    // A second room on a topic they are already named for adds no second topic.
    await matching.engineRoom({ kind: 'planet', id: 'earth.tides' }, [{ person, ended: 'left' }]);
    const standing = await standingOf(person);
    expect(standing.engineRooms).toBe(1);
    expect(standing.topics).toHaveLength(3);
    // The topics they left or were removed from are named apart, so matching can remember them after their rooms are gone.
    expect(standing.left).toHaveLength(3);
    expect(standing.left).toEqual(expect.arrayContaining([{ kind: 'system', id: 'space' }]));
    expect(standing.topics).toEqual(
      expect.arrayContaining([
        { kind: 'planet', id: 'earth.tides' },
        { kind: 'system', id: 'space' },
        { kind: 'planet', id: 'earth.seasons' },
      ]),
    );
    // The answer is a count and topics: no room, member, name or time.
    expect(Object.keys(standing).sort()).toEqual(['engineRooms', 'left', 'topics']);
  });

  it('counts a room that is resting or paused, and nothing of a deleted room', async () => {
    const person = await matching.reader({ optedIn: false });
    await matching.engineRoom({ kind: 'planet', id: 'earth.tides' }, [{ person }], 'paused');
    await matching.engineRoom({ kind: 'planet', id: 'space.stars' }, [{ person }], 'deleted');
    expect(await standingOf(person)).toEqual({
      engineRooms: 1,
      topics: [{ kind: 'planet', id: 'earth.tides' }],
      left: [],
    });
  });

  it('counts no room of another person', async () => {
    const person = await matching.reader({ optedIn: false });
    const stranger = await matching.reader({ optedIn: false });
    await matching.engineRoom({ kind: 'planet', id: 'earth.tides' }, [{ person: stranger }]);
    expect(await standingOf(person)).toEqual({ engineRooms: 0, topics: [], left: [] });
  });
});
