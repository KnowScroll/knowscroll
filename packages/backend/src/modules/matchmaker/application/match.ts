import { groupReaders, type ProposedGroup, type Reader, type Relations, type Topic } from '../domain/grouping.js';
import { INPUTS_STALE_MS, POOL_LIMIT } from '../domain/schedule.js';
import type { MatchPorts, PersonRef, PoolRow } from './ports.js';
import { makeVisit } from './visit.js';

/** What one nightly pass made. Counts for logs; no person, no topic and no reason. */
export interface MatchResult {
  /** Opted-in people the pool held. */
  readonly considered: number;
  /** Times a person's own scope was entered to check them. */
  readonly visits: number;
  /** People who did not qualify when their own scope checked them. */
  readonly dropped: number;
  /** The groups proposed, checked against every member's own scope. A room is written for each by `matchmaker.write-room`. */
  readonly groups: readonly ProposedGroup[];
  /** Whom the members of those groups are, as a job names them: their universe, epoch and recording generation. IDs only. */
  readonly people: ReadonlyMap<string, PersonRef>;
}

/** Worker consumer of the scheduled `matchmaker.match`. */
export type Match = (options?: MatchOptions) => Promise<MatchResult>;

/**
 * The operator's `force` narrows the pool to the accounts named and ranks nothing by closeness. Every other rule stays: opt-in, a
 * claimed profile, recording, room for another engine room, blocks and the friends rule.
 */
export interface MatchOptions {
  readonly only?: readonly string[];
}

/** Times the pass groups again after learning something about the people it grouped. Each round either learns or finishes. */
const ROUNDS_MAX = 6;

const pairKey = (a: string, b: string): string => (a < b ? `${a}|${b}` : `${b}|${a}`);

/**
 * The nightly pass (v6 5.3): it groups opted-in people who formed the same planet or star, and proposes the groups. It writes nothing
 * of anyone's except when it last read each person, so it is safe to run twice or late; a room is written for a group, and the people
 * invited, by the step after it.
 *
 * What it reads. The pool is one query over Matchmaker's own opt-ins and inputs: it never reads Geography. People without Rooms
 * (feature control, D-522) are left out of it. It takes the people
 * considered longest ago first, at most `POOL_LIMIT` of them, and then says they were considered, so everyone is read over successive
 * nights. What only a person's own scope can tell, who they have blocked or been blocked by, who their friends are and which engine
 * rooms they are in, is read inside that person's own scope as the system actor `matchmaker.match`, never across people, and only for
 * people the grouping actually proposes. Each such visit also checks the person again from scratch: still opted in, still recording,
 * a claimed profile, a formed planet and room for another engine room.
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
  return async (options = {}) => {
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
    const only = options.only === undefined ? undefined : new Set(options.only);
    const everyone = await p.pool.readPool({
      freshSince: new Date(now.getTime() - INPUTS_STALE_MS),
      limit: p.poolLimit ?? POOL_LIMIT,
    });
    // A pool larger than one pass reads is read over several nights: those read tonight go to the back. An operator's forced room
    // reads a few named people and takes nobody's turn.
    if (only === undefined)
      await p.pool.markConsidered(
        everyone.map((row) => row.universeId),
        now,
      );
    const hasRooms = await p.readHasRooms();
    const pool = everyone.filter(({ accountId }) => hasRooms(accountId) && (only === undefined || only.has(accountId)));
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
      // A forced room is not ranked by how near its systems are.
      closeness: (a: string, b: string) => (only === undefined ? catalogue.closeness(a, b) : undefined),
    };

    const visitOf = makeVisit(p, 'matchmaker.match');
    /** One person's own scope: qualify them again and read their side of the pairs that are named. */
    const visit = (row: PoolRow, others: readonly string[]) =>
      visitOf(
        {
          universeId: row.universeId,
          privacyEpoch: row.privacyEpoch,
          accountId: row.accountId,
          recordingGeneration: row.recordingGeneration,
        },
        others,
        now,
        rules,
      );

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
      people: new Map(
        pool.map((row): [string, PersonRef] => [
          row.accountId,
          {
            universeId: row.universeId,
            privacyEpoch: row.privacyEpoch,
            accountId: row.accountId,
            recordingGeneration: row.recordingGeneration,
          },
        ]),
      ),
    };
  };
}
