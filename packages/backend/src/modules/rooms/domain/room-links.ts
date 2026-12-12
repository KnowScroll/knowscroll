import type { RoomKind } from './kinds.js';
import type { RoomStatus } from './membership.js';

/** The rules of a private room's invite link that need no database, clock or crypto. */

/** How long an ended link is kept: long enough to tell its holder that it ended, and not that it never was. */
export const ENDED_LINK_KEEP_MS = 30 * 24 * 60 * 60 * 1000;

/** What `KS_ROOMS_INVITE_LINK_DAYS` is when a world sets nothing: how many days a link works. */
export const INVITE_LINK_DAYS_DEFAULT = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/** When a link made at `now` runs out. */
export const linkExpiry = (now: Date, days: number): Date => new Date(now.getTime() + days * DAY_MS);

/** Links that ended before this time are deleted when the room makes another. */
export const endedLinkCutoff = (now: Date): Date => new Date(now.getTime() - ENDED_LINK_KEEP_MS);

export type LinkState = 'active' | 'revoked' | 'expired';

/** Whether a link still works. Taken back wins over run out, and expiry is a read-time decision against `expiresAt`: nothing sweeps it. */
export function linkState(link: { readonly revokedAt: Date | null; readonly expiresAt: Date }, now: Date): LinkState {
  if (link.revokedAt !== null) return 'revoked';
  return now.getTime() >= link.expiresAt.getTime() ? 'expired' : 'active';
}

/**
 * Which links a take-back ends. A room has one link for each member, so the maker's take-back ends all of them (the room stops
 * letting anyone in by link) and a member's ends their own.
 */
export const linksToTakeBack = (facts: { readonly isRoomMaker: boolean }): 'all' | 'own' =>
  facts.isRoomMaker ? 'all' : 'own';

/**
 * Whether a link lets people in now, as the room stands: it has not run out or been taken back, and either invites are on or the
 * room's maker made it. The one rule behind the room view's "your link" and "links the room has", so neither shows a link that
 * `judgeLink` would turn away. (A link whose member has left is already taken back when they leave.)
 */
export function linkWorks(
  link: { readonly createdByAccountId: string; readonly revokedAt: Date | null; readonly expiresAt: Date },
  room: { readonly invitesOpen: boolean; readonly makerAccountId: string | null },
  now: Date,
): boolean {
  if (linkState(link, now) !== 'active') return false;
  return room.invitesOpen || room.makerAccountId === link.createdByAccountId;
}

export interface LinkFacts {
  readonly now: Date;
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
  readonly roomKind: RoomKind;
  readonly roomStatus: RoomStatus;
  /** The member who made the link is still in the room. */
  readonly makerIsMember: boolean;
  /** The member who made the link is also the person who looks after the room. */
  readonly makerMadeRoom: boolean;
  /** Whether members other than the room's maker may invite. */
  readonly invitesOpen: boolean;
  /** The person holding the link was removed from the room earlier. */
  readonly holderRemoved: boolean;
  readonly holderHasProfile: boolean;
  /** The holder blocked the person who made the link, or the other way round. */
  readonly blockedEitherWay: boolean;
  /** The room already holds as many people as it may. */
  readonly full: boolean;
}

export type LinkVerdict = 'usable' | 'unavailable' | 'link_revoked' | 'link_expired' | 'room_full';

/**
 * What a link says to the person holding it. The one place the preview and the join both ask, so the two never disagree.
 *
 * Whatever keeps the person out for a reason that is theirs or the room's to keep (a room that is no private room or not open, a
 * removal, no sharing profile, a block either way) is `unavailable` and comes first, so a block can never be told apart from any
 * other answer. Then how the link ended, then a full room. A link counts as taken back when the member who made it has left the room,
 * and when invites are off and it was not made by the room's maker (the maker may always invite).
 */
export function judgeLink(facts: LinkFacts): LinkVerdict {
  if (facts.roomKind !== 'private' || facts.roomStatus !== 'open') return 'unavailable';
  if (facts.holderRemoved || !facts.holderHasProfile || facts.blockedEitherWay) return 'unavailable';
  if (facts.revokedAt !== null) return 'link_revoked';
  if (!facts.makerIsMember || (!facts.invitesOpen && !facts.makerMadeRoom)) return 'link_revoked';
  if (facts.now.getTime() >= facts.expiresAt.getTime()) return 'link_expired';
  return facts.full ? 'room_full' : 'usable';
}
