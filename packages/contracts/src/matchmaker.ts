import { z } from 'zod';
import { ConversationScopeSchema } from './conversations.js';
import { UuidSchema } from './ids.js';
import { RoomKitSchema } from './room-identity.js';
import { RoomInhabitantSchema } from './rooms.js';
import { PublicPersonRefSchema } from './sharing.js';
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

/** Reads the caller's own invitations to engine rooms that wait for an answer. */
export const ReadMatchInvitesSchema = z.strictObject({ version: Version });

/**
 * One invitation as its card shows it (design V6_P02): the room's own name, description, look and topic, how many readers were invited,
 * how many said yes and who (names only: a name and a handle, as any member of a room shows), and the residents with what each role
 * does. It carries nothing of why anyone was matched: no reading, no star, no planet but the room's own topic, no friend and no score
 * (`modules/matchmaker/wall.test.ts` and the invite test in `tests/integration`).
 */
export const MatchInviteSchema = z.strictObject({
  inviteId: UuidSchema,
  roomId: UuidSchema,
  sentAt: z.iso.datetime(),
  /** When the invitation lapses: three days after it was sent. */
  expiresAt: z.iso.datetime(),
  /** What the caller answered: none yet, or yes (the room is waiting for a second person). A "not now" is not shown again. */
  answer: z.enum(['yes']).optional(),
  room: z.strictObject({
    name: z.string().min(1).max(80),
    description: z.string().min(1).max(400),
    look: RoomKitSchema,
    /** The library topic the room is about, and its title. */
    topic: z.strictObject({
      kind: z.enum(['system', 'planet']),
      id: z.string().min(1).max(160),
      title: z.string().min(1).max(160),
    }),
    /** Whether the room has opened: a yes then lets the person in at once. */
    open: z.boolean(),
    /** The room has as many people as it holds: "This room is full now". A yes cannot join it. */
    full: z.boolean(),
    /**
     * The room is open and someone in it is in a block with the caller, either way: "This room is no longer open to you". It says
     * nothing of who or which way, and never that anyone blocked the caller.
     */
    closedToYou: z.boolean(),
    /** How many readers were invited, the caller included ("Matched · 5 readers"). */
    readers: z.number().int().min(1).max(20),
    /** How many have said yes and are shown ("2 said yes"): not counting anyone the caller blocked or who blocked the caller. */
    yes: z.number().int().min(0).max(20),
    /** Who said yes, by name, leaving out anyone the caller blocked or who blocked the caller. */
    yesPeople: z.array(PublicPersonRefSchema).max(20),
    residents: z.array(RoomInhabitantSchema).max(4),
  }),
});
export type MatchInvite = z.infer<typeof MatchInviteSchema>;

export const MatchInvitesSchema = z.strictObject({
  version: Version,
  scope: ConversationScopeSchema,
  invites: z.array(MatchInviteSchema).max(10),
});

/**
 * Answers one invitation. Yes asks to join: the room opens when two have said yes, and a later yes joins an open room while the
 * invitation lasts and the room has room. No ("Not now") puts the card away, and a later yes still works until the invitation lapses.
 * The same answer again changes nothing. A "not now" changed to a yes is refused with the "unprocessable" problem when the rooms the
 * person is in and the invitations that wait already fill the places they may hold.
 */
export const AnswerMatchInviteSchema = z.strictObject({
  version: Version,
  inviteId: UuidSchema,
  answer: z.enum(['yes', 'no']),
});

export const MatchInviteAnsweredSchema = z.strictObject({
  version: Version,
  scope: ConversationScopeSchema,
  inviteId: UuidSchema,
  answer: z.enum(['yes', 'no']),
  /** Whether the person is now in the room: false while it waits for a second yes, and when the room cannot take them. */
  joined: z.boolean(),
  /**
   * Why a yes did not join: `waiting` (the room opens when a second reader says yes), `full` (an open room with no place left) or
   * `closed_to_you` (someone in the room is in a block with the person). The answer is kept in every case. Absent for a no and for a
   * person who is in.
   */
  notJoined: z.enum(['waiting', 'full', 'closed_to_you']).optional(),
  /** The room, so a client can open it once the person is in; none while they are not. */
  roomId: UuidSchema.optional(),
});

export const matchmakerContract = {
  readOptIn: matchmakerPost('/v1/matchmaker/opt-in/read', ReadMatchmakerOptInSchema, MatchmakerOptInSchema),
  setOptIn: matchmakerPost('/v1/matchmaker/opt-in', SetMatchmakerOptInSchema, MatchmakerOptInSchema),
  readInvites: matchmakerPost('/v1/matchmaker/invites/read', ReadMatchInvitesSchema, MatchInvitesSchema),
  answerInvite: matchmakerPost('/v1/matchmaker/invites/answer', AnswerMatchInviteSchema, MatchInviteAnsweredSchema),
};
