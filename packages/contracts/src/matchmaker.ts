import { z } from 'zod';
import { ConversationScopeSchema } from './conversations.js';
import { matchmakerPost } from './social-problems.js';

/**
 * Opt-in matching (Rooms v6, #965): whether a person wants KnowScroll to put them in small closed rooms with strangers who read
 * the same thing, and whether they are told when it does. The contract carries two switches and whether the person can turn
 * matching on, and nothing about how they are matched: no planet, no star, no reading and no reason ever appears in a matchmaker
 * answer (the wall test in `modules/matchmaker/wall.test.ts` and `matchmaker.test.ts` here).
 */
const Version = z.literal('matchmaker.v1');

/** Reads the caller's own opt-in. */
export const ReadMatchmakerOptInSchema = z.strictObject({ version: Version });

/**
 * Changes the caller's own opt-in. Each switch is the state wanted, so asking for the state a switch already has changes nothing.
 * Turning matching on needs a claimed sharing profile (members of a room show by name); turning it off stops new invitations and
 * leaves every room as it is. The "Tell me when I'm matched" switch may be changed whether or not matching is on.
 */
export const SetMatchmakerOptInSchema = z
  .strictObject({
    version: Version,
    enabled: z.boolean().optional(),
    notifyOnMatch: z.boolean().optional(),
  })
  .refine((body) => body.enabled !== undefined || body.notifyOnMatch !== undefined, 'Name a switch to change.');

export const MatchmakerOptInSchema = z.strictObject({
  version: Version,
  scope: ConversationScopeSchema,
  /** Whether the person wants to be matched. Off until they say so. */
  enabled: z.boolean(),
  /** "Tell me when I'm matched into a new room": an in-app notice, never push. On unless the person turned it off. */
  notifyOnMatch: z.boolean(),
  /** Whether the person has claimed a sharing profile: turning matching on needs one, and the sheet asks them to claim one first when they have none. */
  profileClaimed: z.boolean(),
});
export type MatchmakerOptIn = z.infer<typeof MatchmakerOptInSchema>;

export const matchmakerContract = {
  readOptIn: matchmakerPost('/v1/matchmaker/opt-in/read', ReadMatchmakerOptInSchema, MatchmakerOptInSchema),
  setOptIn: matchmakerPost('/v1/matchmaker/opt-in', SetMatchmakerOptInSchema, MatchmakerOptInSchema),
};
