import { RULES, type KindJoin, type RoomKind } from './kinds.js';

/** Who may join a room, who may act in it, and what a moderator may do. No database, clock or crypto. */

/**
 * A room's status. `deleted` and `forming` are not here on purpose: a deleted room is hidden from everyone and refuses every command,
 * and so is an engine room that is still being formed (written and invited, but not yet opened by two yeses), so no use case ever
 * holds one. The adapters filter them out, and only the delete and the opening write them. `resting` is an engine room nobody has
 * written in for a long time: it can be read, it takes no resident and no new person, and a member's message wakes it.
 */
export type RoomStatus = 'open' | 'paused' | 'closed' | 'resting';
export type RoomRole = 'member' | 'moderator';

/**
 * Why a person cannot join. `removed` and `closed` are final for the person; the others have a way forward. `invite_only` is also
 * what an engine room says: nobody asks to join one.
 */
export type JoinBlock = 'invite_only' | 'profile_needed' | 'paused' | 'closed' | 'removed' | 'full';

/** What the caller's earlier place in the room was, if any. */
export type EarlierPlace = 'never' | 'left' | 'removed';

export interface JoinFacts {
  /** How the room's kind lets people in (`RULES[kind].join`). */
  readonly rule: KindJoin;
  readonly status: RoomStatus;
  readonly earlier: EarlierPlace;
  /** The caller has a claimed sharing profile: members show by name, so a room needs one. */
  readonly hasProfile: boolean;
  /** A current member invited the caller and is still a member. */
  readonly invited: boolean;
  /** The room already has the most members its kind allows. */
  readonly full: boolean;
}

export type JoinDecision = { readonly allowed: true } | { readonly allowed: false; readonly reason: JoinBlock };

/**
 * Whether a person who is not a member may join now. A removed person stays out, a closed or paused
 * room takes nobody, and an invitation opens the door of an invite room. An engine room takes nobody who asks. A full room takes
 * no one more. The profile is asked last so the answer names the way in first.
 */
export function joinDecision(facts: JoinFacts): JoinDecision {
  if (facts.earlier === 'removed') return { allowed: false, reason: 'removed' };
  if (facts.status === 'closed') return { allowed: false, reason: 'closed' };
  if (facts.status === 'paused') return { allowed: false, reason: 'paused' };
  const welcome = facts.rule === 'open' || (facts.rule === 'invite' && facts.invited);
  if (!welcome) return { allowed: false, reason: 'invite_only' };
  if (facts.full) return { allowed: false, reason: 'full' };
  return facts.hasProfile ? { allowed: true } : { allowed: false, reason: 'profile_needed' };
}

/** Messages and new discussions: only while the room is open. A paused or closed room can still be read. */
export const roomAcceptsPosts = (status: RoomStatus): boolean => status === 'open';

/**
 * Whether a message of a member may reach a room in this status: an open room takes it, and a resting room does when its kind says a
 * message wakes it (`RULES.engine.wakeOnMessage`). Everything else about a resting room stays read-only.
 */
export const mayWake = (kind: RoomKind, status: RoomStatus): boolean =>
  status === 'resting' && RULES[kind].wakeOnMessage;
export const roomTakesMessage = (kind: RoomKind, status: RoomStatus): boolean =>
  roomAcceptsPosts(status) || mayWake(kind, status);

export const isModerator = (role: RoomRole): boolean => role === 'moderator';

/**
 * Pause and resume move between `open` and `paused`; a closed room is closed by the operator and
 * moderators cannot reopen it. `undefined` means the action does nothing in this status.
 */
export function statusAfter(action: 'pause' | 'resume', status: RoomStatus): RoomStatus | undefined {
  if (action === 'pause') return status === 'open' ? 'paused' : undefined;
  return status === 'paused' ? 'open' : undefined;
}

/** A moderator removes ordinary members only: not themselves (they can leave) and not each other. */
export function canRemove(
  actor: { readonly accountId: string },
  target: { readonly accountId: string; readonly role: RoomRole },
): boolean {
  return target.role === 'member' && target.accountId !== actor.accountId;
}

/** How much the room's AI inhabitants may speak to one member (R3 question 5). */
export type AiLevel = 'lively' | 'quieter' | 'off';

/**
 * What a member wants to be told about the room inside the app: every message, only a message that names them (the default) or
 * nothing. It is the member's own and nobody else reads it. The notices module has the rule of who is told.
 */
export type NotifySetting = 'all' | 'mentions' | 'off';

/**
 * The level a new member starts at: Lively in a room anyone can enter, Quieter in an engine room (closed to strangers) and Off
 * in a private room, which has no AI. Their own choice replaces it and a person who comes back keeps what they chose.
 */
export const defaultAiLevel = (kind: RoomKind): AiLevel =>
  !RULES[kind].residents ? 'off' : RULES[kind].join === 'open' ? 'lively' : 'quieter';

/** The words that stand in for a member's message when they keep their messages out of what AI reads. */
export const KEPT_OUT_MESSAGE = "[a member's message]";

/** The same for a discussion's title when the member who started it keeps their messages out: a title is their typing. */
export const KEPT_OUT_TOPIC = "[a member's topic]";
