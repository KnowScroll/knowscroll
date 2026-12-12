import {
  ROOM_MEMBERS_LISTED_MAX,
  ROOM_PRESENCE_LEASE_MS,
  ReadRoomMembersSchema,
  RoomMembersSchema,
  type PublicPersonRef,
  type RoomFace,
} from '@knowscroll/contracts';
import type { z } from 'zod';
import type { PersonalAuthority } from '../../identity/public.js';
import { lastHere } from '../domain/last-here.js';
import { hereOf } from '../domain/presence.js';
import { enterRoom } from './gate.js';
import { ok, refuse, roomEnvelope, type Result, type RoomPorts } from './ports.js';
import { inhabitantsOf } from './view.js';

/** The most fresh leases one read looks at; a room with more people here than this lists this many. */
const PRESENCE_READ_LIMIT = 200;

/**
 * The people panel (Rooms v6; screens V5_P03, V6_D01, V6_P04): who has the room open now with the reader first, the other current
 * members with how long ago they were last here, and the residents with their one-line role. Only a member reads it, and everyone else
 * (a stranger, a person who left or was removed, a missing room) gets the same `unavailable`, so nobody learns why. A person who left
 * or was removed is not a current member, so they are in no list.
 *
 * Who the other members are is told only in a room of at most `ROOM_MEMBERS_LISTED_MAX` people: a room that small is a group that
 * knows itself, and a bigger one (an older public room) never lists who is not here. The same rules as every other place that names
 * people apply: a person the reader blocked is left out of every list, and so is a person with no public profile to show. "Last here"
 * is read from the presence lease and said in coarse steps, never as a time (`lastHere`); a member who never opened the room has none.
 * In an engine room each person also carries when they joined, for "joined Tuesday".
 * The AI cast is never among the people. Reading creates nothing and tells nobody.
 */
export function makeMembersRead(p: RoomPorts) {
  return {
    async members(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof RoomMembersSchema>>> {
      const parsed = ReadRoomMembersSchema.safeParse(input);
      if (!parsed.success) return refuse('invalid_input');
      const query = parsed.data;
      const result = await p.withScope(authority, async (scope) => {
        const envelope = { ...roomEnvelope(scope), readId: query.readId };
        const entered = await enterRoom(p, scope, query.roomId, 'read');
        if (entered?.member === undefined) return ok(RoomMembersSchema.parse({ ...envelope, status: 'unavailable' }));
        const { lock, owner } = entered;
        const now = p.now();
        const memberCount = await p.rooms.memberTotal(lock);
        const listed = memberCount <= ROOM_MEMBERS_LISTED_MAX;
        // Strangers who were put together (an engine room) are told when each came; no other kind of room says it.
        const engine = entered.standing.room.kind === 'engine';
        const [present, roster, joined] = await Promise.all([
          p.presence.fresh(lock, new Date(now.getTime() - ROOM_PRESENCE_LEASE_MS), PRESENCE_READ_LIMIT),
          listed ? p.presence.roster(lock, ROOM_MEMBERS_LISTED_MAX) : Promise.resolve([]),
          engine && listed ? p.rooms.currentMembers(lock) : Promise.resolve([]),
        ]);
        const joinedAt = new Map(joined.map((member) => [member.accountId, member.joinedAt.toISOString()]));
        const joinedOf = (account: string) => {
          const at = joinedAt.get(account);
          return at === undefined ? {} : { joinedAt: at };
        };
        const candidates = [...new Set([owner.accountId, ...present, ...roster.map((entry) => entry.accountId)])];
        const others = candidates.filter((account) => account !== owner.accountId);
        const [people, blocked] = await Promise.all([
          p.people.byAccounts(scope, candidates),
          others.length === 0 ? Promise.resolve(new Set<string>()) : p.blocked(scope, owner.accountId, others),
        ]);
        const masked = new Set([...blocked, ...others.filter((account) => !people.has(account))]);
        const here = hereOf({
          present,
          viewer: owner.accountId,
          blocked: masked,
          maxFaces: ROOM_MEMBERS_LISTED_MAX,
        });
        const faces = here.faces.flatMap((account): (RoomFace & { joinedAt?: string })[] => {
          const person = people.get(account);
          return person === undefined ? [] : [{ person, you: account === owner.accountId, ...joinedOf(account) }];
        });
        const hereNow = new Set(here.faces);
        const notHere = roster.flatMap((entry) => {
          const person: PublicPersonRef | undefined = people.get(entry.accountId);
          if (person === undefined || hereNow.has(entry.accountId) || masked.has(entry.accountId)) return [];
          return [
            {
              person,
              ...(entry.lastSeenAt === undefined ? {} : { lastHere: lastHere(entry.lastSeenAt, now) }),
              ...joinedOf(entry.accountId),
            },
          ];
        });
        return ok(
          RoomMembersSchema.parse({
            ...envelope,
            status: 'ready',
            roomId: query.roomId,
            here: faces,
            ...(listed ? { notHere } : {}),
            residents: inhabitantsOf(entered.standing.room.cast),
            memberCount,
          }),
        );
      });
      return result.kind === 'entered' ? result.value : refuse('unavailable');
    },
  };
}
