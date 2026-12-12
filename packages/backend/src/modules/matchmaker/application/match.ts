import {
  groupReaders,
  topicKey,
  type ProposedGroup,
  type Reader,
  type Relations,
  type Topic,
} from '../domain/grouping.js';
import { qualify } from '../domain/qualify.js';
import { INPUTS_STALE_MS, POOL_LIMIT } from '../domain/schedule.js';
import type { MatchPorts, PoolRow } from './ports.js';

/** What one nightly pass made. Counts for logs; no person, no topic and no reason. */
export interface MatchResult {
  /** Opted-in people the pool held. */
  readonly considered: number;
  /** Times a person's own scope was entered to check them. */
  readonly visits: number;
  /** People who did not qualify when their own scope checked them. */
  readonly dropped: number;
  /** The groups proposed, checked against every member's own scope. Rooms are written for them by the next step. */
  readonly groups: readonly ProposedGroup[];
}

/** Worker consumer of the scheduled `matchmaker.match`. */
export type Match = () => Promise<MatchResult>;

/**
 * Friends one person's check reads. A person with more friends than this has friends among a group's strangers that the check
 * does not see; the group is then judged as if they were strangers, which can only let a group of mostly friends through.
 */
const FRIENDS_READ_LIMIT = 1000;
/** Times the pass groups again after learning something about the people it grouped. Each round either learns or finishes. */
const ROUNDS_MAX = 6;

/** What one person's own scope said. */
type Visit =
  | { readonly kind: 'out' }
  | {
      readonly kind: 'in';
      readonly avoided: ReadonlySet<string>;
      readonly relations: readonly { readonly other: string; readonly friends: boolean; readonly blocked: boolean }[];
    };

const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

/** Whether an error is the personal root being held too long: the person is left for tonight and the pass goes on. */
const isBusy = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === 'SCOPE_BUSY';

/**
 * The nightly pass (v6 5.3): it groups opted-in people who formed the same planet or star, and proposes the groups. It writes
 * nothing, so it is safe to run twice or late; a room is written for a group, and the people invited, by the step after it.
 *
 * What it reads. The pool is one query over Matchmaker's own opt-ins and inputs: it never reads Geography. What only a person's own
 * scope can tell, who they have blocked or been blocked by, who their friends are and which engine rooms they are in, is read
 * inside that person's own scope as the system actor `matchmaker.match`, never across people, and only for people the grouping
 * actually proposes. Each such visit also checks the person again from scratch: still opted in, still recording, a claimed profile,
 * a formed planet and room for another engine room.
 *
 * How it settles. It groups the pool, visits the people in the groups it made, learns what each visit says (a person who no longer
 * qualifies is dropped, the topics a person must not be grouped on again, who is blocked or a friend), and groups again, until
 * every member of every group has been visited and every pair in it has been judged. A pair is judged from either person's own
 * scope: one visit tells a person's blocks of the others, the others' blocks of them, and their friends among them. Only a group
 * that stands after that is returned; if the rounds run out before that, the groups not yet judged are left for another night.
 *
 * Nothing it returns says why anyone was matched: a group names its people and its topic.
 */
export function makeMatch(p: MatchPorts): Match {
  return async () => {
    const now = p.now();
    const rules = p.rules();
    const catalogue = await p.catalogue.current();
    const covered = (topic: Topic): boolean => {
      const concept = catalogue.concept(topic.id);
      return (
        concept !== undefined &&
        !concept.retired &&
        concept.servable &&
        concept.kind === (topic.kind === 'planet' ? 'topic' : 'system')
      );
    };
    const pool = await p.pool.readPool({ freshSince: new Date(now.getTime() - INPUTS_STALE_MS), limit: POOL_LIMIT });
    const rows = new Map<string, PoolRow>(pool.map((row) => [row.accountId, row]));
    const avoided = new Map<string, ReadonlySet<string>>();
    const visited = new Set<string>();
    const dropped = new Set<string>();
    const judged = new Map<string, { friends: boolean; blocked: boolean }>();
    const relations: Relations = {
      friends: (a, b) => judged.get(pairKey(a, b))?.friends === true,
      blocked: (a, b) => judged.get(pairKey(a, b))?.blocked === true,
    };
    const seed = now.toISOString().slice(0, 10);
    const groupingRules = {
      minGroup: rules.minGroup,
      maxGroup: rules.maxGroup,
      seed,
      covered,
      closeness: (a: string, b: string) => catalogue.closeness(a, b),
    };

    /** One person's own scope: qualify them again and read their side of the pairs that are named. */
    async function visit(row: PoolRow, others: readonly string[]): Promise<Visit> {
      try {
        const entered = await p.withScope(
          {
            universeId: row.universeId,
            privacyEpoch: row.privacyEpoch,
            actor: { kind: 'system', purpose: 'matchmaker.match' },
          },
          async (scope): Promise<Visit> => {
            if ((await p.fenceOwn(scope)).kind !== 'active') return { kind: 'out' };
            const gate = await p.fenceRecording(scope, row.recordingGeneration);
            const optIn = await p.store.readOptIn(scope);
            const standing = await p.readEngineStanding(scope, row.accountId);
            const waiting = await p.store.waitingInvites(scope, row.accountId, now);
            const verdict = qualify(
              {
                optedIn: optIn?.enabled === true,
                recordingOn: gate.kind === 'recording',
                profileClaimed: (await p.readPeople(scope, { accountIds: [row.accountId] })).length > 0,
                formedPlanets: row.planetKeys.length,
                // An invitation not yet answered is a room the person may be about to join: it holds a place.
                engineRooms: standing.engineRooms + waiting,
              },
              rules,
            );
            if (verdict.kind !== 'qualified') return { kind: 'out' };
            const friends =
              others.length === 0
                ? []
                : (await p.readFriends(scope, row.accountId, { limit: FRIENDS_READ_LIMIT })).map((f) => f.accountId);
            const blockedByMe = await p.readBlocked(scope, row.accountId, others);
            // Server-only: it can only leave a pair out of a group.
            const blockedMe = await p.readBlockers(scope, row.accountId, others);
            return {
              kind: 'in',
              avoided: new Set(standing.topics.map(topicKey)),
              relations: others.map((other) => ({
                other,
                friends: friends.includes(other),
                blocked: blockedByMe.has(other) || blockedMe.has(other),
              })),
            };
          },
        );
        return entered.kind === 'entered' ? entered.value : { kind: 'out' };
      } catch (error) {
        if (isBusy(error)) return { kind: 'out' };
        throw error;
      }
    }

    const readersNow = (): Reader[] =>
      pool
        .filter((row) => !dropped.has(row.accountId))
        .map((row) => ({
          accountId: row.accountId,
          planets: row.planetKeys,
          systems: row.systemKeys,
          avoided: avoided.get(row.accountId) ?? new Set<string>(),
        }));

    /** The people to visit and the pairs each must judge so every group on the table is checked. */
    const needsOf = (groups: readonly ProposedGroup[]): Map<string, Set<string>> => {
      const needs = new Map<string, Set<string>>();
      for (const group of groups)
        for (const [at, a] of group.accountIds.entries()) {
          if (!visited.has(a) && !needs.has(a)) needs.set(a, new Set());
          for (const b of group.accountIds.slice(at + 1))
            if (!judged.has(pairKey(a, b))) {
              const set = needs.get(a) ?? new Set<string>();
              set.add(b);
              needs.set(a, set);
            }
        }
      return needs;
    };

    let visits = 0;
    for (let round = 0; round < ROUNDS_MAX; round++) {
      const needs = needsOf(groupReaders(readersNow(), relations, groupingRules));
      if (needs.size === 0) break;
      for (const [accountId, others] of needs) {
        const row = rows.get(accountId);
        if (row === undefined) continue;
        visits += 1;
        const seen = await visit(row, [...others]);
        visited.add(accountId);
        if (seen.kind === 'out') {
          dropped.add(accountId);
          continue;
        }
        avoided.set(accountId, seen.avoided);
        for (const entry of seen.relations) {
          const key = pairKey(accountId, entry.other);
          const known = judged.get(key);
          judged.set(key, {
            friends: entry.friends || known?.friends === true,
            blocked: entry.blocked || known?.blocked === true,
          });
        }
      }
    }
    // Group once more on everything the last visits said, then keep only a group every member of which was visited, with every pair
    // judged, and none of whom was dropped. When the rounds settled, this is the grouping they settled on.
    const groups = groupReaders(readersNow(), relations, groupingRules);
    const stands = (group: ProposedGroup): boolean =>
      group.accountIds.every((a) => visited.has(a) && !dropped.has(a)) &&
      group.accountIds.every((a, at) => group.accountIds.slice(at + 1).every((b) => judged.has(pairKey(a, b))));
    return {
      considered: pool.length,
      visits,
      dropped: dropped.size,
      groups: groups.filter(stands),
    };
  };
}
