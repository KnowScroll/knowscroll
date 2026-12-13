/**
 * What a resident's profile says about when it may post (v3 R-8b, D-277). A resident's face (its name, voice and interests) is the
 * cast row's, written for the room and checked by `checkCast`; the times here come from the room's ledger. Pure: no database,
 * clock, model or network.
 */
import { FEED_RULES } from './feed.js';

/**
 * When a resident may next post a find, from the one it last posted: after its rest. `undefined` when it has not posted or the rest is
 * already over, so a profile says "NEXT AFTER" only for a time that is still ahead.
 */
export function nextPostAfter(lastFindAt: Date | undefined, now: Date): Date | undefined {
  if (lastFindAt === undefined) return undefined;
  const after = new Date(lastFindAt.getTime() + FEED_RULES.residentRestMs);
  return after.getTime() > now.getTime() ? after : undefined;
}
