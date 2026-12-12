import { ROOM_PRIVATE_MEMBERS_DEFAULT, ROOM_PRIVATE_PER_MAKER_DEFAULT } from '@knowscroll/contracts';
import { describe, expect, it } from 'vitest';
import { planSnapshot } from '../../content/public.js';
import type { PersonalScopeTx } from '../../identity/public.js';
import { PRIVATE_ROOM_DEFAULTS, RULES } from '../domain/kinds.js';
import { maxMembersOf, startingAiLevel } from './joining.js';
import type { CastMember } from '../domain/residents/cast.js';
import { settleAfterExit } from './member-exit.js';
import { hasResident, residentTopicOf, type RoomLock, type RoomPorts, type RoomRow } from './ports.js';
import { roomSummary, youOf } from './view.js';

/** A room's written cast in these tests: an Explainer and a Skeptic, as a room writer's check gives them. */
const CAST: readonly CastMember[] = [
  {
    residentId: 'r1',
    role: 'explainer',
    name: 'Nova',
    voice: 'Explains an idea plainly, with one clear example.',
    interests: ['Plain explanations', 'Finds from the library', 'Where an idea comes from'],
    colour: 'sun',
  },
  {
    residentId: 'r2',
    role: 'skeptic',
    name: 'Halley',
    voice: 'Politely asks what a strong claim rests on.',
    interests: ['Strong claims', 'What the evidence says', 'Myths that stick'],
    colour: 'lilac',
  },
];

const room = (overrides: Partial<RoomRow> = {}): RoomRow => ({
  roomId: '0192f0a0-0001-7000-8000-000000000001',
  name: 'Sunday gang',
  description: 'A private room for friends.',
  guidelines: null,
  kind: 'private',
  topic: null,
  makerAccountId: 'maker',
  invitesOpen: true,
  status: 'open',
  cast: [],
  face: { kit: null },
  ...overrides,
});

const engineRoom = room({
  kind: 'engine',
  topic: { kind: 'system', id: 'machine-learning' },
  makerAccountId: null,
  cast: CAST,
});

describe('the settings of a private room', () => {
  it('have one default in the contract and the same in the rule set, so a world that sets nothing gets the design table', () => {
    expect(ROOM_PRIVATE_MEMBERS_DEFAULT).toBe(RULES.private.maxMembers);
    expect(ROOM_PRIVATE_PER_MAKER_DEFAULT).toBe(RULES.private.perMaker);
    expect(PRIVATE_ROOM_DEFAULTS).toEqual({
      maxMembers: ROOM_PRIVATE_MEMBERS_DEFAULT,
      perMaker: ROOM_PRIVATE_PER_MAKER_DEFAULT,
    });
  });

  it('decide how many a private room holds, and leave an engine room to its rule', () => {
    const ports = { privateRooms: { maxMembers: 6, perMaker: 2 } };
    expect(maxMembersOf(ports, 'private')).toBe(6);
    expect(maxMembersOf(ports, 'engine')).toBe(8);
  });
});

describe('a room with no residents', () => {
  it('has none even if rows say it has, and an engine room keeps its written two', () => {
    expect(hasResident(room({ cast: CAST }), 'r1')).toBe(false);
    expect(hasResident(room({ cast: CAST }), 'r2')).toBe(false);
    expect(hasResident(engineRoom, 'r1')).toBe(true);
    expect(hasResident(engineRoom, 'r2')).toBe(true);
  });

  it('has no topic that a resident could read, and fails loudly if code asks', () => {
    expect(() => residentTopicOf(room())).toThrow('ROOMS_NO_RESIDENT_TOPIC');
    expect(() => residentTopicOf(room({ topic: { kind: 'system', id: 'machine-learning' } }))).toThrow(
      'ROOMS_NO_RESIDENT_TOPIC',
    );
    expect(residentTopicOf(engineRoom)).toEqual({ kind: 'system', id: 'machine-learning' });
  });

  it('starts a private member with the AI Off and an engine member Quieter', () => {
    expect(startingAiLevel('private')).toBe('off');
    expect(startingAiLevel('engine')).toBe('quieter');
  });
});

describe('how a room is named to a client', () => {
  const catalogue = planSnapshot();

  it('says private and no topic for a private room, and engine with its topic for an engine room', () => {
    const summary = roomSummary(room(), catalogue);
    expect(summary).toMatchObject({ kind: 'private', name: 'Sunday gang' });
    expect(summary.topic).toBeUndefined();
    expect(roomSummary(engineRoom, catalogue)).toMatchObject({
      kind: 'engine',
      topic: { kind: 'system', id: 'machine-learning' },
    });
  });

  it('says the member is the maker only for the maker of the room', () => {
    const member = {
      accountId: 'maker',
      endedBy: null,
      aiLevel: 'off' as const,
      keepOut: false,
      notify: 'mentions' as const,
      noticeSeenAt: null,
      joinedAt: new Date(),
    };
    expect(youOf(member, room())).toMatchObject({ isMaker: true });
    expect(youOf({ ...member, accountId: 'someone' }, room())).not.toHaveProperty('isMaker');
    expect(youOf(member, engineRoom)).not.toHaveProperty('isMaker');
  });
});

describe('what a private room does when a person has gone', () => {
  /** The room store's four calls that matter here, over a list of the members who stay. */
  function ports(staying: readonly { accountId: string; joinedAt: Date }[]) {
    const calls: string[] = [];
    const lock = { roomId: 'room' } as unknown as RoomLock;
    const deletedAt = new Date('2026-12-12T08:00:00Z');
    const p = {
      now: () => deletedAt,
      rooms: {
        currentMembers: () => Promise.resolve(staying),
        markDeleted: (_lock: RoomLock, now: Date) => {
          calls.push(now === deletedAt ? 'deleted' : 'deleted at the wrong time');
          return Promise.resolve();
        },
        setMaker: (_lock: RoomLock, accountId: string) => {
          calls.push(`maker:${accountId}`);
          return Promise.resolve();
        },
      },
      enqueuePurgeRoom: (_scope: PersonalScopeTx, job: { roomId: string }) => {
        calls.push(`purge:${job.roomId}`);
        return Promise.resolve();
      },
    } as unknown as RoomPorts;
    const scope = {} as PersonalScopeTx;
    return { p, lock, calls, scope };
  }
  const at = (iso: string) => new Date(iso);

  it('deletes the room when nobody is left, and queues the job that deletes its rows in the same breath', async () => {
    const { p, lock, calls, scope } = ports([]);
    await settleAfterExit(p, scope, lock, room(), 'maker');
    expect(calls).toEqual(['deleted', 'purge:room']);
  });

  it('passes the maker’s role to the member who joined earliest', async () => {
    const { p, lock, calls, scope } = ports([
      { accountId: 'late', joinedAt: at('2026-12-03T00:00:00Z') },
      { accountId: 'early', joinedAt: at('2026-12-01T00:00:00Z') },
    ]);
    await settleAfterExit(p, scope, lock, room(), 'maker');
    expect(calls).toEqual(['maker:early']);
  });

  it('leaves the role alone when someone else goes, and touches no other kind of room', async () => {
    const { p, lock, calls, scope } = ports([{ accountId: 'maker', joinedAt: at('2026-12-01T00:00:00Z') }]);
    await settleAfterExit(p, scope, lock, room(), 'someone');
    await settleAfterExit(p, scope, lock, engineRoom, 'maker');
    expect(calls).toEqual([]);
    const empty = ports([]);
    await settleAfterExit(empty.p, empty.scope, empty.lock, engineRoom, 'anyone');
    expect(empty.calls).toEqual([]);
  });
});
