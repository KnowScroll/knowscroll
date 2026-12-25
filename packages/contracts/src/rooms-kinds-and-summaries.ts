import { z } from 'zod';
import { ConversationContentProjectionSchema } from './conversations.js';
import { UuidSchema } from './ids.js';
import { ResidentColourSchema, RoomIdentitySchema } from './room-identity.js';
import { PublicPersonRefSchema } from './sharing.js';
import { Counter, DiscussionTitle, ResidentName, RoomName } from './rooms-wire.js';

/**
 * The fixed line a resident posts when the library cannot support an answer (D-301). It is code's words, not a model's. The
 * server posts it and the client recognises it to offer nothing to challenge under it.
 */
export const ROOM_NOT_COVERED_LINE = "The library doesn't cover that yet. Ask from here on a Scroll to have one made.";
/** A number of people here is shown from this many; below it the faces speak for themselves (D-069). */
export const ROOM_HERE_COUNT_FROM = 3;
/** How long one heartbeat keeps a person's face in the room. */
export const ROOM_PRESENCE_LEASE_MS = 60_000;
/** How often an open, visible room renews its lease: two missed beats end it. */
export const ROOM_PRESENCE_BEAT_MS = 25_000;
/** The most faces a room view carries; the count may be larger. */
export const ROOM_FACES_MAX = 12;
/** The most discussions a room view or a topics list carries. */
export const DISCUSSIONS_LISTED_MAX = 50;
/**
 * What a room is: its kind is its rule set (who may join and invite, whether AI residents live there, who looks after it).
 * `engine` rooms are made by the matchmaker and `private` rooms by a person; no room is open to anyone.
 */
export const RoomKindSchema = z.enum(['engine', 'private']);
export type RoomKind = z.infer<typeof RoomKindSchema>;
/** `resting`: an engine room nobody has written in for a long time. It can be read; a member's message wakes it. */
export const RoomStatusSchema = z.enum(['open', 'closed', 'resting']);
export type RoomStatus = z.infer<typeof RoomStatusSchema>;
/**
 * The roles an AI resident can play (v6 5.4). A role is fixed behaviour; a room writes the face on top of it. Their words are
 * suggestions; nothing they say makes content.
 */
export const ResidentRoleSchema = z.enum(['explainer', 'skeptic', 'storyteller', 'connector']);
export type ResidentRole = z.infer<typeof ResidentRoleSchema>;
/** A resident's ID inside its room: `r1`, `r2` or `r3`. Stable for the life of the room; it means nothing in another room. */
export const ResidentIdSchema = z.string().regex(/^r[1-9]$/);
export type ResidentId = z.infer<typeof ResidentIdSchema>;
/**
 * What an inhabitant's contribution is: an explanation, a challenge to an assumption, a perspective or a counterexample, or
 * a `find`: the short note a resident wrote about a library asset it chose (v3 R-8).
 */
export const AiContributionKindSchema = z.enum([
  'explanation',
  'assumption',
  'perspective',
  'counterexample',
  'find',
  'conversation',
]);
export type AiContributionKind = z.infer<typeof AiContributionKindSchema>;
/** The label a resident always carries. Fixed by the role, so no client can show one without it. */
export const AI_INHABITANT_LABELS = {
  explainer: 'AI · Explainer',
  skeptic: 'AI · Skeptic',
  storyteller: 'AI · Storyteller',
  connector: 'AI · Connector',
} as const;
/** What each role is for, in the words a screen shows under a resident's name. */
export const AI_INHABITANT_BLURBS = {
  explainer: 'Explains, with finds from the library',
  skeptic: 'Pushes back when a claim goes too far',
  storyteller: 'Tells the story behind it',
  connector: 'Connects it to other things',
} as const;
/** Why a resident spoke on its own. The one-line "why" a screen shows is built from this, never from model text. */
export const RoomSpeechTriggerSchema = z.enum([
  'conversation_starter',
  'unanswered_question',
  'overstated_claim',
  'answer_overstated',
  'feed_find',
  /** One line of a short scene the residents hold while a person is in the room (v6 5.4). */
  'scene',
  /** The welcome of an engine room, with one opening question. */
  'room_opened',
]);
export type RoomSpeechTrigger = z.infer<typeof RoomSpeechTriggerSchema>;
export const RoomInhabitantSchema = z
  .strictObject({
    residentId: ResidentIdSchema,
    role: ResidentRoleSchema,
    name: ResidentName,
    colour: ResidentColourSchema,
    label: z.string(),
    blurb: z.string().min(1).max(80),
  })
  .refine((entry) => entry.label === AI_INHABITANT_LABELS[entry.role]);
export type RoomInhabitant = z.infer<typeof RoomInhabitantSchema>;
/** An AI author. Explicitly not a person: it has no person ID, handle or profile, and always carries its label. */
export const AiAuthorSchema = z
  .strictObject({
    kind: z.literal('ai'),
    residentId: ResidentIdSchema,
    role: ResidentRoleSchema,
    name: ResidentName,
    colour: ResidentColourSchema,
    label: z.string(),
  })
  .refine((author) => author.label === AI_INHABITANT_LABELS[author.role]);
export type AiAuthor = z.infer<typeof AiAuthorSchema>;
export const RoomTopicSchema = z.strictObject({
  kind: z.enum(['system', 'planet']),
  id: z.string().min(1).max(160),
  label: z.string().min(1).max(160),
});
/** A room as lists and previews name it. No member, activity or online count: those are on a member's own view only (D-069). */
export const RoomSummarySchema = z.strictObject({
  roomId: UuidSchema,
  name: RoomName,
  /** What kind of room it is, which decides its rules; a list row shows it ("Private"). */
  kind: RoomKindSchema,
  description: z.string().min(1).max(400),
  /** The library topic the room is about. A private room has none. */
  topic: RoomTopicSchema.optional(),
  status: RoomStatusSchema,
  /** The room's face (D-170): its emblem, palette, motif, motion and cast skins. */
  identity: RoomIdentitySchema.optional(),
});
export type RoomSummary = z.infer<typeof RoomSummarySchema>;
/**
 * What a discussion is for. Every room has one `general`, its place to talk, made with the room. A `topic` is
 * any other discussion, and a `find` is a resident's post about one library asset: it has a root, no starter, and lives in
 * the room's Feed (v3 R-8).
 */
export const RoomDiscussionKindSchema = z.enum(['general', 'topic', 'find']);
export type RoomDiscussionKind = z.infer<typeof RoomDiscussionKindSchema>;
/**
 * What a topic is, from a closed list (D-167): a question, a debate, an explainer or something shared. A tag is a label the
 * starter picks; it gives a topic no behaviour of its own, and a topic need not have one.
 */
export const RoomTopicTagSchema = z.enum(['question', 'debate', 'explainer', 'share']);
export type RoomTopicTag = z.infer<typeof RoomTopicTagSchema>;
/**
 * What a member asked of a resident (D-167): the plain `ask` of a discussion, a `challenge` (the Skeptic tests one
 * message), the `other_side` (the Skeptic argues the opposite of one message), `about` (the Explainer answers one
 * message) or a `mention` (an @name in a message). An asked turn never counts against the unprompted caps.
 */
export const RoomAskKindSchema = z.enum(['ask', 'challenge', 'other_side', 'about', 'mention']);
export type RoomAskKind = z.infer<typeof RoomAskKindSchema>;
/** How much a room's AI inhabitants may speak to one member: Lively, Quieter or Off (R3 question 5). */
export const RoomAiLevelSchema = z.enum(['lively', 'quieter', 'off']);
export type RoomAiLevel = z.infer<typeof RoomAiLevelSchema>;
/**
 * What a member wants to be told about a room, inside the app (Rooms v6, #962): every message (`all`), only a message that names them
 * (`mentions`, the default) or nothing (`off`). It is the member's own and private: nobody else can read it.
 */
export const RoomNotifySchema = z.enum(['all', 'mentions', 'off']);
export type RoomNotify = z.infer<typeof RoomNotifySchema>;
/** The most an unread or mention count says: past it the client shows "99+". */
export const ROOM_BADGE_COUNT_MAX = 99;
/** A discussion in a room list: a content thread when it has a root, a plain discussion otherwise. */
export const RoomDiscussionSummarySchema = z.strictObject({
  discussionId: UuidSchema,
  kind: RoomDiscussionKindSchema,
  title: DiscussionTitle,
  tag: RoomTopicTagSchema.optional(),
  root: ConversationContentProjectionSchema.optional(),
  /** Absent once the starter's account was deleted. */
  startedBy: PublicPersonRefSchema.optional(),
  pinned: z.boolean(),
  lastActivityAt: z.iso.datetime(),
  /** Messages in it that are shown (not removed, not a deleted account's). */
  replyCount: Counter,
  /** Who spoke last, when the reader may be told: the name only, and whether it is a resident. Absent when the reader blocked them. */
  lastReplyBy: z.strictObject({ name: z.string().min(1).max(80), ai: z.boolean() }).optional(),
  /**
   * Present only on a question (tag `question`) that no person but its starter has spoken in: it is still open for people, whatever a
   * resident said (D-242). Absent on every other discussion and on an answered question.
   */
  waiting: z.literal(true).optional(),
});
export type RoomDiscussionSummary = z.infer<typeof RoomDiscussionSummarySchema>;
/** Why a person cannot join now. `removed` and `closed` are not recoverable by the person; the rest are. */
export const RoomJoinBlockSchema = z.enum([
  'invite_only',
  'profile_needed',
  'closed',
  'removed',
  /** The room already has the most people it takes. */
  'full',
]);
export type RoomJoinBlock = z.infer<typeof RoomJoinBlockSchema>;
