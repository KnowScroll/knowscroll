import { MAX_THREAD_FRIENDS } from '@knowscroll/contracts';

/** Rules of content threads that need no database, clock or crypto. */

/** What a thread knows about one member's place in it. */
export interface MemberStanding {
  /** The member has not accepted the invitation yet. */
  readonly pending: boolean;
  /** The member declined or left. */
  readonly left: boolean;
  /**
   * Whether the ground the place stands on still holds: the member's account is active and, when a
   * friend's invitation carried them in, that friendship still stands (D-046).
   */
  readonly stands: boolean;
}

/** Reading the thread and sending into it: joined, not left, ground intact. */
export const canTakePart = (member: MemberStanding): boolean => !member.left && !member.pending && member.stands;

/** Seeing an invitation and answering it: invited, not answered, ground intact. */
export const canAnswerInvitation = (member: MemberStanding): boolean => !member.left && member.pending && member.stands;

/** A friend can be invited when the caller's friendship with them stands and their account is active. */
export function invitable(friend: { readonly lineage: string | null; readonly accountActive: boolean }): boolean {
  return friend.lineage !== null && friend.accountActive;
}

/**
 * Who shows as a participant: people whose place stands (joined or invited). A member whose friendship
 * ended, who left or who declined is not listed, and nothing says why.
 */
export const isParticipant = (member: MemberStanding): boolean => !member.left && member.stands;

/**
 * Whether one more person can be invited into a thread that has started (D-510). A seat is taken by everybody whose place can
 * still stand: joined or invited, and also while their account is suspended, because they can come back. Whoever declined,
 * left or lost the friendship that carried them has none, so they can be invited again.
 */
export function hasSeatFor(
  members: readonly { readonly accountId: string; readonly seated: boolean }[],
  accountId: string,
): boolean {
  const seated = members.filter((member) => member.seated);
  return seated.length <= MAX_THREAD_FRIENDS && !seated.some((member) => member.accountId === accountId);
}
