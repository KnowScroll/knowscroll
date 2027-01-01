/**
 * Room stations on a person's own map (#245, U01, U02, D-051) over real PostgreSQL: a station is an engine room the person is in,
 * and sits beside a system the person's Geography holds; a room can sit beside different places on different maps, a room the person
 * is not in has no station, and a station says nothing about who is in the room. Authored CI geography, no formation, no model.
 */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '@knowscroll/backend/infrastructure/postgres';
import { giveOnlyTo, giveToEverybody } from '../support/access.js';
import { createTestDatabase, type TestDatabase } from '../support/database.js';
import { joinRoom, roomWorld, seedRoom, unwrap, type RoomWorld } from '../support/rooms.js';
import { seedFriend, type Friend } from '../support/talk.js';
import { authoredWorld, seedAuthoredGeography } from '../support/visit-world.js';

const version = 'rooms.v1' as const;

describe('room stations on a personal map (real PostgreSQL)', () => {
  let database: TestDatabase<Database>;
  let world: RoomWorld;
  let rooms: Map<string, string>;

  beforeAll(async () => {
    database = await createTestDatabase<Database>('rooms_stations');
    world = await roomWorld(database);
    rooms = new Map();
    for (const id of ['earth', 'space'])
      rooms.set(id, (await seedRoom(world, { slug: id, topic: { kind: 'system', id } })).roomId);
  });
  afterAll(async () => {
    await world.close();
    await database.drop();
  });

  const stationsOf = async (person: Friend) =>
    unwrap(await world.rooms.stations(person.authority, { version, readId: randomUUID() }));

  /** A person who is a member of both rooms. */
  const memberOfBoth = async () => {
    const person = await seedFriend(world.db, world.friends);
    for (const roomId of rooms.values()) unwrap(await joinRoom(world, person, roomId));
    return person;
  };

  it('places a room beside each established system of the person’s own map, and nowhere else', async () => {
    const person = await memberOfBoth();
    const seeded = await seedAuthoredGeography(world.db, person);
    const answer = await stationsOf(person);
    expect(answer.stations.map((station) => station.room.topic!.id).sort()).toEqual(['earth', 'space']);
    for (const station of answer.stations) {
      const system = seeded.systems.find((candidate) => candidate.conceptId === station.room.topic!.id);
      expect(station.placement).toEqual({ systemId: system?.id });
      expect(station.room.roomId).toBe(rooms.get(station.room.topic!.id));
    }
  });

  it('has no station for a room the person is not in, though their map holds its system', async () => {
    const person = await seedFriend(world.db, world.friends);
    await seedAuthoredGeography(world.db, person);
    expect((await stationsOf(person)).stations).toEqual([]);
    unwrap(await joinRoom(world, person, rooms.get('earth')!));
    expect((await stationsOf(person)).stations.map((station) => station.room.topic!.id)).toEqual(['earth']);
  });

  it('has nothing to place for a person with no map, and nothing is created by asking', async () => {
    const person = await seedFriend(world.db, world.friends);
    const before = await world.db.selectFrom('rooms.members').select('room_id').execute();
    expect((await stationsOf(person)).stations).toEqual([]);
    expect(await world.db.selectFrom('rooms.members').select('room_id').execute()).toHaveLength(before.length);
  });

  it('has nothing to place for a person without the Universe, and has it all again when the Universe is back', async () => {
    const person = await memberOfBoth();
    await seedAuthoredGeography(world.db, person);
    await giveOnlyTo(world.db, ['universe'], []);
    try {
      expect((await stationsOf(person)).stations).toEqual([]);
    } finally {
      await giveToEverybody(world.db, ['universe']);
    }
    expect((await stationsOf(person)).stations).toHaveLength(2);
  });

  it('puts the same room beside different places on different maps', async () => {
    const first = await memberOfBoth();
    const second = await seedFriend(world.db, world.friends);
    const firstWorld = await seedAuthoredGeography(world.db, first);
    const secondWorld = await seedAuthoredGeography(world.db, second, [authoredWorld[0]!]);
    unwrap(await joinRoom(world, second, rooms.get('earth')!));
    const a = (await stationsOf(first)).stations.find((station) => station.room.topic!.id === 'earth');
    const b = (await stationsOf(second)).stations.find((station) => station.room.topic!.id === 'earth');
    expect(a?.room.roomId).toBe(b?.room.roomId);
    expect(a?.placement.systemId).toBe(firstWorld.systems.find((system) => system.conceptId === 'earth')?.id);
    expect(b?.placement.systemId).toBe(secondWorld.systems[0]?.id);
    expect(a?.placement.systemId).not.toBe(b?.placement.systemId);
    // The second person's map holds no space system, so no space station.
    expect((await stationsOf(second)).stations.map((station) => station.room.topic!.id)).toEqual(['earth']);
  });

  it('never places a room beside a hypothetical system, and hides a closed room', async () => {
    const person = await memberOfBoth();
    await seedAuthoredGeography(world.db, person, [
      { conceptId: 'earth', label: 'Earth', hypothetical: true, planets: [] },
      { conceptId: 'space', label: 'Space', planets: [] },
    ]);
    expect((await stationsOf(person)).stations.map((station) => station.room.topic!.id)).toEqual(['space']);
    await world.db.updateTable('rooms.rooms').set({ status: 'closed' }).where('slug', '=', 'space').execute();
    try {
      expect((await stationsOf(person)).stations).toEqual([]);
    } finally {
      await world.db.updateTable('rooms.rooms').set({ status: 'open' }).where('slug', '=', 'space').execute();
    }
  });

  it('shows no member, count, online or activity, and the same answer shape to everyone', async () => {
    const person = await memberOfBoth();
    await seedAuthoredGeography(world.db, person);
    const members = await Promise.all([seedFriend(world.db, world.friends), seedFriend(world.db, world.friends)]);
    for (const member of members) unwrap(await joinRoom(world, member, rooms.get('earth')!));
    const answer = await stationsOf(person);
    const keys = new Set<string>();
    const collect = (value: unknown): void => {
      if (Array.isArray(value)) value.forEach(collect);
      else if (value !== null && typeof value === 'object')
        for (const [key, child] of Object.entries(value)) {
          keys.add(key);
          collect(child);
        }
    };
    collect(answer);
    // Only these fields exist: nothing counts, names or times anyone. `identity` and the words under it are the room's
    // face (D-170), and `sky` its stars (D-176): closed-vocabulary words and figures of the room, the same for every member.
    expect([...keys].sort()).toEqual(
      [
        'accent',
        'accountId',
        'cast',
        'description',
        'emblem',
        'explainer',
        'finished',
        'frame',
        'glyph',
        'ground',
        'id',
        'identity',
        'ink',
        'kind',
        'kit',
        'label',
        'lit',
        'motif',
        'motion',
        'name',
        'of',
        'palette',
        'placement',
        'privacyEpoch',
        'readId',
        'room',
        'roomId',
        'scope',
        'skeptic',
        'sky',
        'state',
        'stations',
        'status',
        'systemId',
        'topic',
        'version',
      ].sort(),
    );
    expect(JSON.stringify(answer)).not.toContain(members[0].accountId);
  });
});
