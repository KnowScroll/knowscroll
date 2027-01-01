import { beforeEach, describe, expect, it } from 'vitest';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import type { EngineStanding } from '../../rooms/public.js';
import { makeMatch } from './match.js';
import type { MatchPorts, OptInRow, PoolRow } from './ports.js';

const NOW = new Date('2026-12-12T21:30:00.000Z');
const id = (n: number) => `0199b000-0000-7000-8000-${n.toString(16).padStart(12, '0')}`;
const RULES = { minGroup: 4, maxGroup: 8, maxEngineRooms: 3 };
const optedIn: OptInRow = { enabled: true, notifyMatch: true, changedAt: NOW, nextCheckAt: null };

/** What the world holds of one person: what only their own scope can tell. */
interface Person {
  readonly n: number;
  planets: string[];
  systems: string[];
  optedIn: boolean;
  claimed: boolean;
  recording: 'recording' | 'paused' | 'stale';
  engineRooms: number;
  waiting: number;
  /** The topics of the engine rooms they are in, left or were removed from. */
  rooms: { kind: 'planet' | 'system'; id: string }[];
  /** Accounts that are their friends. */
  friends: Set<string>;
  hasRooms: boolean;
  /** Topics matching itself remembers: left or removed from for good, or a "not now" still in its cooldown. */
  remembered: { kind: 'planet' | 'system'; id: string }[];
  /** Accounts they blocked. */
  blocked: Set<string>;
  /** Accounts that blocked them. */
  blockedBy: Set<string>;
  busy: boolean;
}

const person = (n: number, planets: string[] = ['space.black-holes'], patch: Partial<Person> = {}): Person => ({
  n,
  planets,
  systems: [],
  optedIn: true,
  hasRooms: true,
  claimed: true,
  recording: 'recording',
  engineRooms: 0,
  waiting: 0,
  rooms: [],
  remembered: [],
  friends: new Set(),
  blocked: new Set(),
  blockedBy: new Set(),
  busy: false,
  ...patch,
});
const account = (p: Pick<Person, 'n'>) => id(p.n);
const universe = (p: Pick<Person, 'n'>) => id(1000 + p.n);

interface World {
  readonly ports: MatchPorts;
  /** Accounts whose own scope was entered, in order, and the actors it was entered as. */
  readonly visits: string[];
  readonly actors: PersonalAuthority['actor'][];
  readonly poolReads: { count: number };
  readonly seen: { freshSince?: Date; limit?: number };
  /** The universes the pool was told were considered, and when. */
  readonly considered: { universeIds: readonly string[]; at: Date }[];
}

function world(
  people: readonly Person[],
  options: { covered?: (topic: string) => boolean; pool?: readonly Person[] } = {},
): World {
  const byUniverse = new Map(people.map((p) => [universe(p), p]));
  const byAccount = new Map(people.map((p) => [account(p), p]));
  const visits: string[] = [];
  const actors: PersonalAuthority['actor'][] = [];
  const poolReads = { count: 0 };
  const seen: World['seen'] = {};
  const considered: World['considered'] = [];
  const owner = (scope: PersonalScopeTx) => byUniverse.get(scope.authority.universeId)!;
  const pool: PoolRow[] = (options.pool ?? people).map((p) => ({
    universeId: universe(p),
    accountId: account(p),
    privacyEpoch: 1,
    recordingGeneration: 1,
    planetKeys: p.planets,
    systemKeys: p.systems,
  }));
  const accountsOf = (ids: readonly string[]) =>
    ids.map((other) => byAccount.get(other)).filter((p) => p !== undefined);
  const ports: MatchPorts = {
    withScope: (authority, work) => {
      const who = byUniverse.get(authority.universeId)!;
      actors.push(authority.actor);
      if (who.busy) {
        return Promise.reject(Object.assign(new Error('busy'), { code: 'SCOPE_BUSY' }));
      }
      visits.push(account(who));
      return work({ authority } as unknown as PersonalScopeTx).then((value) => ({ kind: 'entered' as const, value }));
    },
    fenceOwn: () =>
      Promise.resolve({ kind: 'active', owner: { accountId: id(1), universeId: id(2), privacyEpoch: 1 } }),
    fenceRecording: (scope) => {
      const state = owner(scope).recording;
      return Promise.resolve(
        state === 'recording' ? { kind: state, scope: {} as never } : { kind: state, currentGeneration: 1 },
      );
    },
    readPeople: (scope) =>
      Promise.resolve(
        owner(scope).claimed
          ? [
              {
                accountId: account(owner(scope)),
                person: { kind: 'person', personId: id(9), handle: 'h', displayName: 'H' },
              },
            ]
          : [],
      ),
    readFriends: (scope) =>
      Promise.resolve(
        [...owner(scope).friends].map((friend) => ({
          accountId: friend,
          person: { kind: 'person', personId: id(9), handle: 'h', displayName: 'H' },
        })),
      ),
    readBlocked: (scope, _account, candidates) =>
      Promise.resolve(new Set(candidates.filter((other) => owner(scope).blocked.has(other)))),
    readBlockers: (scope, _account, candidates) =>
      Promise.resolve(new Set(candidates.filter((other) => owner(scope).blockedBy.has(other)))),
    readHasRooms: () => Promise.resolve((accountId) => byAccount.get(accountId)?.hasRooms ?? false),
    readEngineStanding: (scope): Promise<EngineStanding> =>
      Promise.resolve({ engineRooms: owner(scope).engineRooms, topics: owner(scope).rooms, left: [] }),
    store: {
      readOptIn: (scope: PersonalScopeTx) => Promise.resolve(owner(scope).optedIn ? optedIn : undefined),
      readInputs: (scope: PersonalScopeTx) =>
        Promise.resolve({ planetKeys: owner(scope).planets, systemKeys: owner(scope).systems }),
      // Each unanswered invitation holds a place: only how many matters to the match, so each is a bare row.
      waitingInvites: (scope: PersonalScopeTx) =>
        Promise.resolve(Array.from({ length: owner(scope).waiting }, () => ({}) as never)),
      readAvoided: (scope: PersonalScopeTx) => Promise.resolve(owner(scope).remembered),
    } as unknown as MatchPorts['store'],
    pool: {
      readPool: (query) => {
        poolReads.count += 1;
        seen.freshSince = query.freshSince;
        seen.limit = query.limit;
        return Promise.resolve(pool);
      },
      markConsidered: (universeIds, at) => {
        considered.push({ universeIds, at });
        return Promise.resolve();
      },
    },
    catalogue: {
      current: () =>
        Promise.resolve({
          concept: (topic: string) => ({
            kind: topic.includes('.') ? 'topic' : 'system',
            retired: false,
            servable: options.covered?.(topic) ?? true,
          }),
          closeness: () => undefined,
        } as never),
      release: () => Promise.resolve(undefined),
    },
    rules: () => RULES,
    now: () => NOW,
  };
  void accountsOf;
  return { ports, visits, actors, poolReads, seen, considered };
}

/** Four readers of one planet, made fresh for each test: a test may give them blocks or friends. */
let four: Person[] = [];
beforeEach(() => {
  four = [1, 2, 3, 4].map((n) => person(n));
});
const accountsOf = (...people: Person[]) => people.map(account).sort();

describe('the nightly match (v6 5.3)', () => {
  it('groups four readers of the same planet and checks each in their own scope as the system actor matchmaker.match', async () => {
    const w = world(four);
    const result = await makeMatch(w.ports)();
    expect(result.groups).toEqual([
      { topic: { kind: 'planet', id: 'space.black-holes' }, accountIds: accountsOf(...four) },
    ]);
    expect(new Set(w.visits)).toEqual(new Set(accountsOf(...four)));
    expect(w.actors.every((actor) => actor.kind === 'system' && actor.purpose === 'matchmaker.match')).toBe(true);
    expect(result).toMatchObject({ considered: 4, dropped: 0 });
  });

  it('reads the pool once, only inputs fresh enough, and a bounded number of people', async () => {
    const w = world(four);
    await makeMatch(w.ports)();
    expect(w.poolReads.count).toBe(1);
    expect(w.seen.freshSince).toEqual(new Date(NOW.getTime() - 48 * 3_600_000));
    expect(w.seen.limit).toBe(5000);
  });

  it('says which people it read, so the next pass reads the ones considered longest ago first', async () => {
    const people = [...four, person(5)];
    const w = world(people);
    await makeMatch(w.ports)();
    expect(w.considered).toEqual([{ universeIds: people.map(universe), at: NOW }]);
  });

  it('reads as many people as the pool limit says, and no more', async () => {
    const w = world(four);
    await makeMatch({ ...w.ports, poolLimit: 3 })();
    expect(w.seen.limit).toBe(3);
  });

  it('does not move anyone in the rotation when it is narrowed to named accounts, as an operator’s forced room is', async () => {
    const w = world(four);
    await makeMatch(w.ports)({ only: four.map(account) });
    expect(w.considered).toEqual([]);
  });

  it('does not group a person on a topic matching remembers: one they left, or a "not now" still cooling', async () => {
    four[0]!.remembered = [{ kind: 'planet', id: 'space.black-holes' }];
    const w = world(four);
    expect((await makeMatch(w.ports)()).groups).toEqual([]);
  });

  it('enters nobody’s scope for a reader no group needs', async () => {
    const alone = person(9, ['earth.oceans']);
    const w = world([...four, alone]);
    await makeMatch(w.ports)();
    expect(w.visits).not.toContain(account(alone));
  });

  it('is the same answer when it runs again on the same pool', async () => {
    const people = [...four, ...[5, 6, 7, 8, 9, 10].map((n) => person(n))];
    const first = await makeMatch(world(people).ports)();
    const second = await makeMatch(world(people).ports)();
    expect(second.groups).toEqual(first.groups);
  });

  describe('who a person’s own scope drops', () => {
    it.each([
      ['has turned matching off', { optedIn: false }],
      ['has paused recording', { recording: 'paused' as const }],
      ['moved to another recording generation', { recording: 'stale' as const }],
      ['has no claimed profile', { claimed: false }],
      ['is in as many engine rooms as the limit', { engineRooms: 3 }],
      ['holds a place with an invitation not yet answered, as the last of three', { engineRooms: 2, waiting: 1 }],
    ])('does not group a person who %s', async (_reason, patch) => {
      const dropped = person(5, ['space.black-holes'], patch);
      const result = await makeMatch(world([...four, dropped]).ports)();
      expect(result.groups.flatMap((group) => group.accountIds)).not.toContain(account(dropped));
    });

    it('groups the others without them, when enough are left', async () => {
      const w = world([...four, person(5, ['space.black-holes'], { engineRooms: 3 })]);
      const result = await makeMatch(w.ports)();
      expect(result.groups.map((group) => group.accountIds)).toEqual([accountsOf(...four)]);
      expect(result.dropped).toBe(1);
    });

    it('makes no group when the dropped person was needed to reach four', async () => {
      const result = await makeMatch(
        world([person(1), person(2), person(3), person(4, ['space.black-holes'], { claimed: false })]).ports,
      )();
      expect(result.groups).toEqual([]);
    });

    it('keeps a person with two engine rooms and no invitation, one short of the limit', async () => {
      const result = await makeMatch(
        world([...four.slice(0, 3), person(4, ['space.black-holes'], { engineRooms: 2 })]).ports,
      )();
      expect(result.groups).toHaveLength(1);
    });

    it('does not group a person with no formed planet, whatever the pool said', async () => {
      const inputs = [...four.slice(0, 3), person(4, [], { systems: ['space'] })];
      expect((await makeMatch(world(inputs).ports)()).groups.filter((g) => g.topic.kind === 'planet')).toEqual([]);
    });
  });

  describe('a room a person is in, left or was removed from', () => {
    const topic = { kind: 'planet' as const, id: 'space.black-holes' };

    it('does not put them in another room on that topic', async () => {
      const left = person(5, ['space.black-holes'], { rooms: [topic] });
      const result = await makeMatch(world([...four, left]).ports)();
      expect(result.groups.map((group) => group.accountIds)).toEqual([accountsOf(...four)]);
    });

    it('makes no group when four are needed and one of them left a room on the topic', async () => {
      const left = person(4, ['space.black-holes'], { rooms: [topic] });
      expect((await makeMatch(world([...four.slice(0, 3), left]).ports)()).groups).toEqual([]);
    });

    it('still allows the same person a room on another topic', async () => {
      const left = person(1, ['space.black-holes', 'earth.oceans'], { rooms: [topic] });
      const others = [2, 3, 4].map((n) => person(n, ['earth.oceans']));
      const result = await makeMatch(world([left, ...others]).ports)();
      expect(result.groups.map((group) => group.topic.id)).toEqual(['earth.oceans']);
    });
  });

  describe('never two people where one blocked the other', () => {
    it('leaves out the second person when the first blocked them', async () => {
      const [a, b, c, d] = four as [Person, Person, Person, Person];
      // Each side of a block says so in its own scope: a blocked b, and b was blocked by a.
      a.blocked.add(account(b));
      b.blockedBy.add(account(a));
      const e = person(5);
      const result = await makeMatch(world([a, b, c, d, e]).ports)();
      const members = result.groups.flatMap((group) => group.accountIds);
      expect(members.includes(account(a)) && members.includes(account(b))).toBe(false);
      expect(result.groups).toHaveLength(1);
    });

    it('does the same when the block is the other way: the first person was blocked by the second', async () => {
      const [a, b, c, d] = four as [Person, Person, Person, Person];
      b.blocked.add(account(a));
      a.blockedBy.add(account(b));
      const e = person(5);
      const result = await makeMatch(world([a, b, c, d, e]).ports)();
      const members = result.groups.flatMap((group) => group.accountIds);
      expect(members.includes(account(a)) && members.includes(account(b))).toBe(false);
      expect(result.groups).toHaveLength(1);
    });

    it('makes no group at four when two of them are blocked', async () => {
      const [a, b] = four as [Person, Person, Person, Person];
      a.blocked.add(account(b));
      b.blockedBy.add(account(a));
      expect((await makeMatch(world(four).ports)()).groups).toEqual([]);
    });
  });

  describe('never only friends', () => {
    it('makes no group of four who are all friends of each other', async () => {
      const people = [1, 2, 3, 4].map((n) => person(n));
      for (const p of people) for (const q of people) if (p !== q) p.friends.add(account(q));
      expect((await makeMatch(world(people).ports)()).groups).toEqual([]);
    });

    it('makes a group where friends sit with a stranger', async () => {
      const people = [1, 2, 3, 4].map((n) => person(n));
      const [a, b, c] = people as [Person, Person, Person, Person];
      for (const p of [a, b, c]) for (const q of [a, b, c]) if (p !== q) p.friends.add(account(q));
      expect((await makeMatch(world(people).ports)()).groups).toHaveLength(1);
    });
  });

  describe('a topic the library covers', () => {
    it('never makes a group on a topic the library does not cover', async () => {
      const result = await makeMatch(world(four, { covered: (topic) => topic !== 'space.black-holes' }).ports)();
      expect(result.groups.filter((group) => group.topic.id === 'space.black-holes')).toEqual([]);
    });
  });

  describe('when no planet gathers enough readers', () => {
    it('groups on a system whose star every member formed', async () => {
      const people = [1, 2, 3, 4].map((n) => person(n, [`t.p${n}`], { systems: ['space'] }));
      const result = await makeMatch(world(people).ports)();
      expect(result.groups).toEqual([{ topic: { kind: 'system', id: 'space' }, accountIds: accountsOf(...people) }]);
    });
  });

  describe('a busy person', () => {
    it('is left out for tonight and the pass goes on', async () => {
      const busy = person(5, ['space.black-holes'], { busy: true });
      const result = await makeMatch(world([...four, busy]).ports)();
      expect(result.groups.map((group) => group.accountIds)).toEqual([accountsOf(...four)]);
    });

    it('lets any other failure through, so the job runs again', async () => {
      const w = world(four);
      const failing: MatchPorts = {
        ...w.ports,
        readEngineStanding: () => Promise.reject(new Error('database went away')),
      };
      await expect(makeMatch(failing)()).rejects.toThrow('database went away');
    });
  });

  it('proposes nothing from an empty pool', async () => {
    expect(await makeMatch(world([]).ports)()).toEqual({
      considered: 0,
      visits: 0,
      dropped: 0,
      groups: [],
      people: new Map(),
    });
  });

  it('says nothing of why anyone was matched: a group names its people and its topic only', async () => {
    const result = await makeMatch(world(four).ports)();
    for (const group of result.groups) expect(Object.keys(group).sort()).toEqual(['accountIds', 'topic']);
  });
});
