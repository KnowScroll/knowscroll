import type { PersonalScopeTx } from '../../identity/public.js';
import { RULES, type RoomKind } from '../domain/kinds.js';
import { defaultAiLevel, joinDecision, type AiLevel, type JoinDecision } from '../domain/membership.js';
import type { EnteredRoom } from './gate.js';
import { earlierPlaceOf, type RoomPorts } from './ports.js';

/**
 * The most current members a room of this kind holds in this world: a private room's number is a setting
 * (`KS_ROOMS_PRIVATE_MAX_MEMBERS`), any other kind's is its rule's. None: no limit.
 */
export const maxMembersOf = (p: Pick<RoomPorts, 'privateRooms'>, kind: RoomKind): number | null =>
  kind === 'private' ? p.privateRooms.maxMembers : RULES[kind].maxMembers;

/** The AI level a person who joins this kind of room starts at (their own choice replaces it). */
export const startingAiLevel = (kind: RoomKind): AiLevel => defaultAiLevel(kind);

/**
 * Whether the caller, who is not a member, may join this room now: the kind's rule, the room's status, an earlier removal, an
 * invitation, whether the room is full and whether the caller has a sharing profile. The one place both the preview ("what holds
 * me back") and the join itself ask, so the two can never disagree.
 */
export async function joinOutcome(p: RoomPorts, scope: PersonalScopeTx, entered: EnteredRoom): Promise<JoinDecision> {
  const { lock, owner, standing } = entered;
  const { room } = standing;
  const limit = maxMembersOf(p, room.kind);
  return joinDecision({
    rule: RULES[room.kind].join,
    status: room.status,
    earlier: earlierPlaceOf(standing.own),
    hasProfile: await p.people.hasProfile(scope, owner.accountId),
    invited: standing.invited,
    full: limit !== null && (await p.rooms.memberTotal(lock)) >= limit,
  });
}
