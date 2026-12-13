/** The rules of an engine room's life after it opens: when it rests, when a rested room is deleted and how many people it can still take. No database, clock or crypto. */

export const DAY_MS = 86_400_000;

/** When quiet began: the later of the room's opening and the last message by a person. */
export function quietSince(openedAt: Date, lastPersonMessageAt: Date | undefined): Date {
  return lastPersonMessageAt !== undefined && lastPersonMessageAt.getTime() > openedAt.getTime()
    ? lastPersonMessageAt
    : openedAt;
}

/**
 * Whether an open room has been quiet for `restAfterDays` days (`RULES[kind].restAfterDays`; none for a kind that never rests). The
 * count starts at the opening, so a room nobody has written in yet is not rested the moment it opens.
 */
export function restDue(facts: {
  readonly openedAt: Date;
  readonly lastPersonMessageAt: Date | undefined;
  readonly now: Date;
  readonly restAfterDays: number | null;
}): boolean {
  if (facts.restAfterDays === null) return false;
  return (
    facts.now.getTime() - quietSince(facts.openedAt, facts.lastPersonMessageAt).getTime() >=
    facts.restAfterDays * DAY_MS
  );
}

/** Whether a resting room has rested for `deleteAfterDays` days (`KS_ROOMS_RESTING_DELETE_DAYS`) and goes. */
export const deleteRestedDue = (facts: {
  readonly restedAt: Date;
  readonly now: Date;
  readonly deleteAfterDays: number;
}): boolean => facts.now.getTime() - facts.restedAt.getTime() >= facts.deleteAfterDays * DAY_MS;

/** How many more people a room that holds `members` can take; no limit for a kind with none. */
export const seatsLeft = (facts: { readonly members: number; readonly maxMembers: number | null }): number =>
  facts.maxMembers === null ? Number.POSITIVE_INFINITY : Math.max(0, facts.maxMembers - facts.members);
