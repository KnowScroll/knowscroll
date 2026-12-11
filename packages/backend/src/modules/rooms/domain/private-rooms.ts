import { RULES, type RoomKind } from './kinds.js';

/** The rules of a person's private room that need no database. */

/** What a private room says it is in places that need a description: a line that names no topic and no AI. */
export const PRIVATE_ROOM_DESCRIPTION = 'A private room for friends.';

/**
 * Whether a member may invite a friend. A kind with no invitations never does; in a kind that has them, any member may while
 * invites are on, and the maker always.
 */
export function mayInvite(
  kind: RoomKind,
  facts: { readonly invitesOpen: boolean; readonly isMaker: boolean },
): boolean {
  return RULES[kind].invite === 'members' && (facts.isMaker || facts.invitesOpen);
}

/**
 * Whether a member does what the room's kind says its keeper does (pinning a topic): the maker of a private room, a moderator of a
 * library room. An engine room is looked after by the operator, who is no member, so no member does.
 */
export function mayLookAfter(
  kind: RoomKind,
  facts: { readonly isMaker: boolean; readonly isModerator: boolean },
): boolean {
  const care = RULES[kind].care;
  return care === 'maker' ? facts.isMaker : care === 'moderator' ? facts.isModerator : false;
}

/** Whether a person who has made `made` private rooms (not counting deleted ones) may make one more. */
export const canMakeAnother = (made: number, limit: number): boolean => made < limit;

/** Whether `adding` more people fit in a room that has `current` members, against its limit (none: no limit). */
export const fitsInRoom = (input: {
  readonly current: number;
  readonly adding: number;
  readonly limit: number | null;
}): boolean => input.limit === null || input.current + input.adding <= input.limit;

/** The maker removes another member, never themselves (they leave, and the room passes on). */
export const makerMayRemove = (
  actor: { readonly accountId: string },
  target: { readonly accountId: string },
): boolean => actor.accountId !== target.accountId;

/**
 * The member the maker's role passes to: the one who joined earliest, and by account ID when two joined at the same moment, so
 * every process picks the same person. The caller passes the current members other than the one leaving. Nobody: the room has
 * no one left.
 */
export function successorOf(
  members: readonly { readonly accountId: string; readonly joinedAt: Date }[],
): string | undefined {
  let best: { readonly accountId: string; readonly joinedAt: Date } | undefined;
  for (const member of members) {
    if (
      best === undefined ||
      member.joinedAt.getTime() < best.joinedAt.getTime() ||
      (member.joinedAt.getTime() === best.joinedAt.getTime() && member.accountId < best.accountId)
    )
      best = member;
  }
  return best?.accountId;
}

/**
 * Whether a person who is not a member may see the room's preview (its name, its maker and whether they may join). A room anyone may
 * join shows itself to anyone. A room that is joined by invitation shows itself only to a person with a standing invitation, and never to one
 * who was removed; an engine room shows itself to nobody outside it. To everyone else it is a room that does not exist.
 */
export function strangerMayPreview(
  kind: RoomKind,
  facts: { readonly invited: boolean; readonly removed: boolean },
): boolean {
  const join = RULES[kind].join;
  return join === 'open' || (join === 'invite' && !facts.removed && facts.invited);
}

/** The unique name a private room has inside the system (the `slug` column), from its ID alone. Nobody sees or types it. */
export const privateRoomSlug = (roomId: string): string => `private-${roomId.replaceAll('-', '')}`;
