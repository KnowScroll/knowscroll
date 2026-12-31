import { topicKey } from '../domain/grouping.js';
import { DAY_MS, seatsToFill } from '../domain/lifecycle.js';
import { INPUTS_STALE_MS, POOL_LIMIT } from '../domain/schedule.js';
import type { PersonRef, PoolRow, SettlePorts } from './ports.js';
import { admitYesSayers } from './admit.js';
import { makeVisit } from './visit.js';

/** Counts of one settle, for logs. No room, no person. */
export interface SettleResult {
  /** Rooms opened because two people had said yes at the same moment. */
  readonly opened: number;
  /** Rooms deleted because their invitations lapsed with too few yeses (or never went out). */
  readonly lapsed: number;
  /** People asked into open rooms that were short of people. */
  readonly toppedUp: number;
  /** Rooms that began to rest. */
  readonly rested: number;
  /** Rested rooms deleted. */
  readonly deleted: number;
}

/** Worker consumer of the scheduled `matchmaker.settle`. */
export type Settle = () => Promise<SettleResult>;

/** Rooms one settle handles of each kind: a handful, since a room is made a night at a time. */
const ROOMS_PER_STEP = 100;
/** People a top-up looks at for one room before it gives up until the next settle. */
const CANDIDATES_PER_ROOM = 10;
/** An invitation never went out, or its people are gone: a forming room this long past its invitations is deleted. */
const STALE_FORMING_GRACE_DAYS = 1;

/** 32-bit FNV-1a: a stable order for who is asked first, with no clock or randomness. */
function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let at = 0; at < text.length; at++) {
    hash ^= text.charCodeAt(at);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/**
 * What keeps engine rooms alive (v6 5.3): the cron, and again after a person answers. Each step changes a room only from the state it
 * expects and none depends on another having run, so a second run, or two at once, finds nothing left to do.
 *
 * Off means hidden, never deleted (D-522): while nobody in a room has Rooms, every settle starts the room's clocks and its invitations
 * again before anything else, and does nothing to it: every later step leaves out the rooms found hidden at the start. When one of them
 * has Rooms again, the room has its full time before it.
 *
 * 1. Opens a room that two people said yes to at the same moment, so neither saw the other's answer: one of the yes-sayers' own scope
 *    is entered as the system actor `matchmaker.settle` and the room's people are let in, as the answer itself does (a lapsed yes is
 *    not counted or let in, and two people in a block are not let in together).
 * 2. Deletes the forming rooms whose invitations have all lapsed with nobody in (fewer than two yeses in three days), and the invitations
 *    with them: nothing is left. A forming room older than its invitations ever were, with none to show for it, goes too.
 * 3. Rests the open rooms nobody has written in for `RULES.engine.restAfterDays`, and deletes the rooms that have rested for
 *    `KS_ROOMS_RESTING_DELETE_DAYS`, with their invitations.
 * 4. Tops up an open room that has fewer than `KS_MATCHMAKER_MIN_GROUP` people, counting those already asked: one newly matched person
 *    on the room's own topic, qualified like any other, not blocked with a member, not a friend of every member (the room must still hold
 *    a pair of strangers), never someone who left or was removed from a room on the topic. A resting room is never topped up.
 */
export function makeSettle(p: SettlePorts): Settle {
  const visitOf = makeVisit(p, 'matchmaker.settle');

  /**
   * Keeps the rooms whose people are all without Rooms as they are, and says which they are. A room nobody is in is not one of them. Of
   * the invitations to such a room only those of people without Rooms wait: somebody who has Rooms sees theirs, and it ends as any other.
   */
  async function holdHiddenRooms(now: Date): Promise<ReadonlySet<string>> {
    const [hasRooms, living, waiting] = [
      await p.readHasRooms(),
      await p.lifecycle.living(),
      await p.invites.waitingPeople(now),
    ];
    const held = living
      .filter(({ roomId, status, memberAccountIds }) => {
        const people = status === 'forming' ? (waiting.get(roomId) ?? []) : memberAccountIds;
        return people.length > 0 && !people.some(hasRooms);
      })
      .map(({ roomId }) => roomId);
    await p.lifecycle.restartClocks(held, now);
    const accountIds = held.flatMap((roomId) => waiting.get(roomId) ?? []).filter((accountId) => !hasRooms(accountId));
    await p.invites.keepWaiting(
      { roomIds: held, accountIds },
      now,
      new Date(now.getTime() + p.rules().inviteDays * DAY_MS),
    );
    return new Set(held);
  }

  async function openReadyRooms(now: Date, held: ReadonlySet<string>): Promise<number> {
    const rules = p.rules();
    let opened = 0;
    for (const ready of await p.invites.readyRooms({ now, openAt: rules.openAt, limit: ROOMS_PER_STEP })) {
      if (held.has(ready.roomId)) continue;
      const entered = await p.withScope(
        {
          universeId: ready.person.universeId,
          privacyEpoch: ready.person.privacyEpoch,
          actor: { kind: 'system', purpose: 'matchmaker.settle' },
        },
        async (scope) => {
          if ((await p.fenceOwn(scope)).kind !== 'active') return false;
          const result = await admitYesSayers({ ...p, openAt: () => rules.openAt }, scope, {
            me: ready.person.accountId,
            roomId: ready.roomId,
            now,
          });
          return result.kind === 'done' && result.opened;
        },
      );
      if (entered.kind === 'entered' && entered.value) opened += 1;
    }
    return opened;
  }

  /** Deletes forming rooms nobody can open, and the invitations that pointed at them. */
  async function lapseRooms(now: Date, held: ReadonlySet<string>): Promise<number> {
    const rules = p.rules();
    let lapsed = 0;
    const gone: string[] = [];
    for (const roomId of await p.invites.lapsedRooms(now, ROOMS_PER_STEP))
      if (!held.has(roomId) && (await p.lifecycle.deleteForming(roomId, now)) === 'deleted') {
        lapsed += 1;
        gone.push(roomId);
      }
    const stale = await p.lifecycle.deleteStaleForming({
      createdBefore: new Date(now.getTime() - (rules.inviteDays + STALE_FORMING_GRACE_DAYS) * DAY_MS),
      now,
      hidden: held,
    });
    gone.push(...stale);
    await p.invites.deleteForRooms(gone);
    return lapsed + stale.length;
  }

  /** The candidates for one open room, in the night's order: people whose inputs name the room's topic, not already asked or in it. */
  function candidatesFor(
    pool: readonly PoolRow[],
    room: {
      readonly roomId: string;
      readonly topic: { readonly kind: 'planet' | 'system'; readonly id: string };
      readonly memberAccountIds: readonly string[];
    },
    invited: ReadonlySet<string>,
    seed: string,
  ): PoolRow[] {
    const members = new Set(room.memberAccountIds);
    return pool
      .filter((row) => !members.has(row.accountId) && !invited.has(row.accountId))
      .filter((row) => (room.topic.kind === 'planet' ? row.planetKeys : row.systemKeys).includes(room.topic.id))
      .sort(
        (a, b) =>
          fnv1a(`${seed}\u0000${room.roomId}\u0000${a.accountId}`) -
            fnv1a(`${seed}\u0000${room.roomId}\u0000${b.accountId}`) || (a.accountId < b.accountId ? -1 : 1),
      );
  }

  async function topUp(now: Date, held: ReadonlySet<string>): Promise<number> {
    const rules = p.rules();
    const rooms = await p.lifecycle.openRoomsBelow({ fewerThan: rules.minGroup, limit: ROOMS_PER_STEP });
    if (rooms.length === 0) return 0;
    const waiting = await p.invites.waitingByRoom(
      rooms.map((room) => room.roomId),
      now,
    );
    let pool: readonly PoolRow[] | undefined;
    let invitedCount = 0;
    const seed = now.toISOString().slice(0, 10);
    for (const room of rooms) {
      if (held.has(room.roomId)) continue;
      if (
        seatsToFill({
          members: room.memberAccountIds.length,
          waiting: waiting.get(room.roomId) ?? 0,
          minGroup: rules.minGroup,
        }) === 0
      )
        continue;
      pool ??= await p.pool.readPool({ freshSince: new Date(now.getTime() - INPUTS_STALE_MS), limit: POOL_LIMIT });
      const invited = await p.invites.invitedTo(room.roomId);
      const candidates = candidatesFor(pool, room, invited, seed).slice(0, CANDIDATES_PER_ROOM);
      for (const row of candidates) {
        const person: PersonRef = {
          universeId: row.universeId,
          privacyEpoch: row.privacyEpoch,
          accountId: row.accountId,
          recordingGeneration: row.recordingGeneration,
        };
        const seen = await visitOf(person, room.memberAccountIds, now, rules);
        if (seen.kind === 'out') continue;
        if (seen.avoided.has(topicKey(room.topic))) continue;
        if (seen.relations.some((relation) => relation.blocked)) continue;
        // The room must keep a pair of strangers: a person who is a friend of everyone in it adds none.
        if (room.memberAccountIds.length > 0 && seen.relations.every((relation) => relation.friends)) continue;
        if ((await p.inviter(person, { roomId: room.roomId, topic: room.topic })) === 'invited') {
          invitedCount += 1;
          break;
        }
      }
    }
    return invitedCount;
  }

  return async () => {
    const now = p.now();
    const rules = p.rules();
    const held = await holdHiddenRooms(now);
    const opened = await openReadyRooms(now, held);
    const lapsed = await lapseRooms(now, held);
    const rested = (await p.lifecycle.restQuiet({ now, hidden: held })).length;
    const deletedRooms = await p.lifecycle.deleteRested({
      now,
      deleteAfterDays: rules.restingDeleteDays,
      hidden: held,
    });
    await p.invites.deleteForRooms(deletedRooms);
    const toppedUp = await topUp(now, held);
    return { opened, lapsed, toppedUp, rested, deleted: deletedRooms.length };
  };
}
