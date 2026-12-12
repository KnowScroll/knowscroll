/**
 * The rules of an invitation's life and of the room it is for (v6 5.3), as pure functions over facts the caller read: how long an
 * invitation lasts, what an answer does, when a room opens and when it is short of people. No database, clock or queue.
 */

export const DAY_MS = 86_400_000;

/** When an invitation sent now lapses (`KS_MATCHMAKER_INVITE_DAYS`, three by default). */
export function inviteWindow(now: Date, days: number): { readonly sentAt: Date; readonly expiresAt: Date } {
  return { sentAt: now, expiresAt: new Date(now.getTime() + days * DAY_MS) };
}

/** What the matchmaker knows of one invitation. */
export interface InviteFacts {
  readonly answer: 'yes' | 'no' | undefined;
  /** The person became a member of the room. */
  readonly joined: boolean;
  readonly expiresAt: Date;
}

const lapsed = (invite: InviteFacts, now: Date): boolean => invite.expiresAt.getTime() <= now.getTime();

/**
 * What asking for `wanted` does to an invitation. The same answer again changes nothing; a "not now" may become a yes while the invitation
 * lasts; a yes is never taken back here (a person who joined leaves the room itself); and nothing changes once it has lapsed.
 */
export function answerPlan(facts: {
  readonly invite: InviteFacts;
  readonly wanted: 'yes' | 'no';
  readonly now: Date;
}): 'record' | 'same' | 'refuse' {
  const { invite, wanted } = facts;
  if (lapsed(invite, facts.now)) return 'refuse';
  if (invite.answer === wanted) return 'same';
  if (invite.answer === 'yes') return 'refuse';
  return 'record';
}

/** Whether the room opens with this many yeses (`KS_MATCHMAKER_OPEN_AT`, two). */
export const opensNow = (facts: { readonly yes: number; readonly openAt: number }): boolean =>
  facts.yes >= facts.openAt;

/**
 * Whether a room has enough yeses and a yes-sayer who is not yet in: what the settle opens when two people answered at the same moment
 * and neither saw the other's yes.
 */
export const readyToOpen = (facts: {
  readonly yes: number;
  readonly notJoined: number;
  readonly openAt: number;
}): boolean => opensNow(facts) && facts.notJoined > 0;

/**
 * Whether an invitation holds one of the person's places among their engine rooms (`KS_MATCHMAKER_MAX_ENGINE_ROOMS`): while it waits for an
 * answer, or while a yes waits for the room to open. A no, a lapsed invitation and a joined one hold none (a joined room counts as a
 * membership).
 */
export function holdsPlace(facts: { readonly invite: InviteFacts; readonly now: Date }): boolean {
  const { invite } = facts;
  if (lapsed(invite, facts.now) || invite.answer === 'no' || invite.joined) return false;
  return true;
}

/** How many more people to invite to an open room: the minimum it should hold less its members and the people already invited. */
export const seatsToFill = (facts: {
  readonly members: number;
  readonly waiting: number;
  readonly minGroup: number;
}): number => Math.max(0, facts.minGroup - facts.members - facts.waiting);

/**
 * Whether a person who gave up their place (a "not now") may take it back: the rooms they are in now, with the other invitations that
 * hold a place, must stay below `KS_MATCHMAKER_MAX_ENGINE_ROOMS`. A "not now" frees the place, so they may have been asked elsewhere.
 */
export const canTakePlace = (facts: {
  readonly engineRooms: number;
  readonly waitingElsewhere: number;
  readonly maxEngineRooms: number;
}): boolean => facts.engineRooms + facts.waitingElsewhere < facts.maxEngineRooms;
