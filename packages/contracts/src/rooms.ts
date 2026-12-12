import { z } from 'zod';
import {
  ConversationContentProjectionSchema,
  ConversationContentRefSchema,
  ConversationScopeSchema,
  ConversationTextSchema,
  MESSAGE_REACTION_KINDS,
  MessageReactionKindSchema,
} from './conversations.js';
import { AbuseCategorySchema } from './feedback.js';
import { CommandIdSchema, UuidSchema } from './ids.js';
import { ResidentColourSchema, RoomIdentitySchema, RoomKitDraftSchema } from './room-identity.js';
import {
  LeaveQuestionSchema,
  QuestionLeftAcceptanceSchema,
  QuestionNoticeAcceptanceSchema,
  RoomQuestionsSchema,
  SetQuestionNoticeSchema,
} from './room-quiet.js';
import {
  JoinWatchSchema,
  LeaveWatchSchema,
  ReadRoomWatchSchema,
  ReadWatchReelsSchema,
  RoomWatchSchema,
  RoomWatchStripSchema,
  StartWatchSchema,
  StopWatchSchema,
  WatchJoinedAcceptanceSchema,
  WatchLeftAcceptanceSchema,
  WatchReelSchema,
  WatchReelsSchema,
  WatchStartedAcceptanceSchema,
  WatchStoppedAcceptanceSchema,
} from './room-watch.js';
import {
  PostRoomFindSchema,
  ROOM_POST_TITLE_MAX_CHARS,
  ROOM_POST_WORDS_MAX_CHARS,
  RoomFeedSortSchema,
  RoomFeedWindowSchema,
  RoomFindPostedAcceptanceSchema,
  RoomPostVoteAcceptanceSchema,
  RoomSourceSchema,
  VoteRoomPostSchema,
} from './room-posts.js';
import {
  RequestRoomReelSchema,
  RoomReelAcceptanceSchema,
  RoomReelCardSchema,
  RoomReelStateSchema,
} from './room-reels.js';
import {
  NewDebateSchema,
  RoomDebateSchema,
  RoomMessageStarSchema,
  RoomNamingSchema,
  RoomSkySchema,
  RoomStarSchema,
} from './room-sky.js';
import { PublicPersonRefSchema } from './sharing.js';
import { roomsPost } from './social-problems.js';
import { ResolvedSnippetAnchorSchema, SnippetAnchorSchema, SnippetCardSchema, ThreadEpisodeSchema } from './threads.js';

/**
 * Idea rooms (blueprint §17, D-051): a room bound to a library topic, the discussions held in it
 * and, in a discussion, the Reel or Scroll it is about. Rooms own their members, messages and
 * moderation. A room message is conversation, never consumption evidence: joining, chatting,
 * pinning and asking an AI inhabitant create no exposure, observation or Keep. No answer says what
 * anyone has watched.
 *
 * Counts and presence follow D-069. The only count or activity fields a room may carry are these, each
 * on a member's own view of the room: `here.faces` (who has the room open, by public profile, never an AI
 * inhabitant), `here.count` (only from three people here), `memberTotal` and `lastMessageAt`. A list, a
 * preview and a station carry none of them, and no field says "online" with a number below three. The room's sky
 * (stars lit, finished constellations) is on a member's view and on a member's station only (D-176).
 *
 * AI inhabitants are labelled authors of their own kind (`kind: 'ai'`), never a person. They answer when a member
 * asks and, under the room's caps, speak on their own (D-068); a message they wrote on their own carries why. Each
 * has a name from a fixed catalogue, shown beside its label. A moderator's hidden message keeps its place and number.
 */
const Version = z.literal('rooms.v1');
const Revision = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
const Counter = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const Limit = z.number().int().min(1).max(50);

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

function isPublicLabel(value: string): boolean {
  return (
    value.trim() === value &&
    [...value].every((character) => {
      const point = character.codePointAt(0)!;
      return point >= 32 && (point < 127 || point > 159);
    })
  );
}

export const RoomJoinRuleSchema = z.enum(['open', 'friends_of_members', 'invite_only']);
export type RoomJoinRule = z.infer<typeof RoomJoinRuleSchema>;
/**
 * What a room is: its kind is its rule set (who may join and invite, whether AI residents live there, who looks after it).
 * `library` is the six public subject rooms and goes in a later release; `engine` rooms are made by the matchmaker and `private`
 * rooms by a person.
 */
export const RoomKindSchema = z.enum(['engine', 'private', 'library']);
export type RoomKind = z.infer<typeof RoomKindSchema>;
/** `resting`: an engine room nobody has written in for a long time. It can be read; a member's message wakes it. */
export const RoomStatusSchema = z.enum(['open', 'paused', 'closed', 'resting']);
export type RoomStatus = z.infer<typeof RoomStatusSchema>;
export const RoomRoleSchema = z.enum(['member', 'moderator']);
export type RoomRole = z.infer<typeof RoomRoleSchema>;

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

/** A resident's own name, written for its room (D-163): one word of two to sixteen letters. Never a person's: it always comes with the AI label. */
const ResidentName = z.string().min(1).max(24).refine(isPublicLabel);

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

const RoomName = z.string().min(1).max(80).refine(isPublicLabel);
const DiscussionTitle = z.string().min(1).max(80).refine(isPublicLabel);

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
  /** How people get in, as the kind decides it: `open` for a library room, `invite_only` for any other. */
  joinRule: RoomJoinRuleSchema,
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
  'paused',
  'closed',
  'removed',
  /** The room already has the most people it takes. */
  'full',
]);
export type RoomJoinBlock = z.infer<typeof RoomJoinBlockSchema>;

const Read = { version: Version, readId: UuidSchema };
const ScopedRead = { ...Read, scope: ConversationScopeSchema };
const Command = { version: Version, commandId: CommandIdSchema };
const Receipt = {
  version: Version,
  scope: ConversationScopeSchema,
  commandId: CommandIdSchema,
  recordedAt: z.iso.datetime(),
  replayed: z.boolean(),
  outcome: z.literal('accepted'),
};
const continuation = <T extends z.ZodType>(cursor: T) =>
  z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('end') }),
    z.strictObject({ kind: z.literal('more'), cursor }),
  ]);

/** Opaque positions in one discussion, like the conversation cursors: they grant nothing and every read rechecks access. */
export const RoomHistoryCursorSchema = z.string().regex(/^krh1_[A-Za-z0-9_-]{22,1024}$/);
export const RoomChangesCursorSchema = z.string().regex(/^krc1_[A-Za-z0-9_-]{22,1024}$/);

// --- The sky (v3 R-5) ------------------------------------------------------------------------

/** A member reads the room's sky: the stars, the constellation, and the name vote while one is open. */
export const ReadRoomSkySchema = z.strictObject({ ...Read, roomId: UuidSchema });
export const RoomSkyViewSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  z.strictObject({
    ...ScopedRead,
    status: z.literal('ready'),
    sky: RoomSkySchema,
    /** The newest stars first: the act and day of each and, for this reader, the moment that earned it (R3 E5). */
    stars: z.array(RoomStarSchema).max(28),
    /** The most stars the room can earn in a day in this world (D-174), so a screen never states a number of its own. */
    starsPerDay: z.number().int().min(1).max(50),
    /** Present while the latest finished constellation has no name. */
    naming: RoomNamingSchema.optional(),
  }),
]);
export type RoomSkyView = z.infer<typeof RoomSkyViewSchema>;

/**
 * A member chooses one of the three names offered for a constellation; they may change it until it closes. The command names
 * the constellation the voter saw (`naming.constellation`), so a tap on a sheet that is out of date, after that constellation
 * was named and the next one opened, is refused instead of counting for another constellation's name at the same place.
 */
export const NameConstellationSchema = z.strictObject({
  ...Command,
  roomId: UuidSchema,
  constellation: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  candidate: z.number().int().min(0).max(2),
});
export const ConstellationVoteAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('sky.name'),
  roomId: UuidSchema,
  constellation: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  candidate: z.number().int().min(0).max(2),
});

/** A member votes on a debate's side, and may change it until it closes. */
export const VoteDebateSchema = z.strictObject({
  ...Command,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  side: z.enum(['a', 'b']),
});
export const DebateVoteAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('debate.vote'),
  roomId: UuidSchema,
  discussionId: UuidSchema,
  side: z.enum(['a', 'b']),
});

// --- Lists and the room itself -------------------------------------------------------------

/** The rooms the caller belongs to or is invited to, for Talk. Rooms the caller has not joined are never listed here. */
export const ReadRoomListSchema = z.strictObject({ ...Read });
export const RoomListItemSchema = z.strictObject({
  room: RoomSummarySchema,
  standing: z.enum(['member', 'moderator', 'invited']),
  /** The member's own notification setting for the room; absent for a room the caller is only invited to. */
  notify: RoomNotifySchema.optional(),
  /**
   * With "All messages" only: how many shown messages from other people came after the reader's marks across the room's discussions,
   * at most `ROOM_BADGE_COUNT_MAX`. The reader's own figure, never anyone else's.
   */
  unread: z.number().int().min(0).max(ROOM_BADGE_COUNT_MAX).optional(),
  /**
   * With "All messages" or "Only when someone mentions me": how many unread notices of a mention of the reader the room holds, at most
   * `ROOM_BADGE_COUNT_MAX`. The reader's own figure, never anyone else's.
   */
  mentions: z.number().int().min(0).max(ROOM_BADGE_COUNT_MAX).optional(),
});
export type RoomListItem = z.infer<typeof RoomListItemSchema>;
export const RoomListSchema = z.strictObject({
  ...ScopedRead,
  status: z.literal('ready'),
  items: z.array(RoomListItemSchema).max(100),
});

/** The caller's own place in a room: their AI level, whether their messages are kept out of what AI reads, and the notice. */
export const RoomYouSchema = z.strictObject({
  aiLevel: RoomAiLevelSchema,
  /** What they are told about the room inside the app. */
  notify: RoomNotifySchema,
  /** Their messages are replaced by a placeholder before any model reads the room (R3 question 6). */
  keepOut: z.boolean(),
  /** When they acknowledged the AI notice; absent until they do, and then the notice shows only in the room menu. */
  noticeSeenAt: z.iso.datetime().optional(),
  /** Present, and true, only for the person who made a private room: they rename it, remove people and may turn invites off. */
  isMaker: z.literal(true).optional(),
  /**
   * Present only while the caller has an invite link that works, and then only when it ends: never the secret, which is shown once,
   * when the link is made. A link that ran out, was taken back or stopped working because invites were turned off is absent.
   */
  link: z.strictObject({ expiresAt: z.iso.datetime() }).optional(),
});
export type RoomYou = z.infer<typeof RoomYouSchema>;

/** One person who has the room open. `you` marks the caller's own face. */
export const RoomFaceSchema = z.strictObject({ person: PublicPersonRefSchema, you: z.boolean() });
export type RoomFace = z.infer<typeof RoomFaceSchema>;

/**
 * Who is here (D-069). Faces always; `count` only when three or more people are here, so "0 online" and
 * "1 online" cannot be said. The AI cast is never in either. A blocked person is left out of both for the blocker.
 */
export const RoomHereSchema = z
  .strictObject({
    faces: z.array(RoomFaceSchema).max(ROOM_FACES_MAX),
    count: z.number().int().min(ROOM_HERE_COUNT_FROM).max(Number.MAX_SAFE_INTEGER).optional(),
  })
  .refine((here) =>
    here.count === undefined
      ? here.faces.length < ROOM_HERE_COUNT_FROM
      : here.faces.length >= ROOM_HERE_COUNT_FROM && here.count >= here.faces.length,
  );
export type RoomHere = z.infer<typeof RoomHereSchema>;

/**
 * What the room's AI may do, as the rules in force say it (D-068, D-167). Shown to every member in the room menu. Asked
 * turns have their own bounds and never count against the unprompted ones.
 */
export const RoomLimitsSchema = z.strictObject({
  asked: z.strictObject({
    perPersonPerHour: z.number().int().positive(),
    perRoomPerDay: z.number().int().positive(),
  }),
  unprompted: z.strictObject({
    /** At most one reply per this many human messages. */
    humanMessagesPerTurn: z.number().int().positive(),
    perHour: z.number().int().positive(),
    /** What a room earns for its residents to spend unprompted (v6 5.5): this many turns for each human message... */
    turnsPerMessage: z.number().min(0).max(24),
    /** ...and this many for each hour that one person has the room open. A day of the room is bounded by what it earned, not by a number. */
    turnsPerPersonHour: z.number().min(0).max(24),
    explainerPerHour: z.number().int().positive(),
    skepticPerHour: z.number().int().positive(),
  }),
  /** How often residents post a find on their own (D-248): a few times a day for the room, and a rest for each resident. */
  feed: z.strictObject({
    postsPerDay: z.number().int().positive(),
    restHours: z.number().int().positive(),
    /** How many posts a member may make in this room on one UTC day (D-271). */
    memberPostsPerDay: z.number().int().positive(),
  }),
});
export type RoomLimits = z.infer<typeof RoomLimitsSchema>;

/**
 * The welcome a resident gives a member who has not yet read the AI notice. A template filled from the room's own name
 * and topic: it is not a model's words and costs no call (D-168).
 */
export const RoomWelcomeSchema = z.strictObject({
  resident: AiAuthorSchema,
  text: z.string().min(1).max(400),
});
export type RoomWelcome = z.infer<typeof RoomWelcomeSchema>;

/**
 * "While you were away": what a resident wrote, once for a window, for members who came back after a long absence
 * (D-169). It is the resident's own and labelled; `since` is when this member left, `coversFrom` where the words start.
 * Present only for the member it was written for, until they dismiss it; absent for a member whose AI level is Off.
 */
export const RoomAwaySchema = z
  .strictObject({
    resident: AiAuthorSchema,
    since: z.iso.datetime(),
    state: z.enum(['preparing', 'ready']),
    text: z.string().min(1).max(1200).optional(),
    coversFrom: z.iso.datetime().optional(),
    /** The reader's level is Quieter: show one line, the words on request. */
    folded: z.literal(true).optional(),
  })
  .refine((away) => (away.state === 'ready') === (away.text !== undefined));
export type RoomAway = z.infer<typeof RoomAwaySchema>;

// --- Residents' feed and the room's memory (v3 R-8, D-247 to D-249) ---------------------------

/** The most finds one read of the feed carries: the newest. The feed is a window, not an archive. */
export const ROOM_FEED_POSTS_MAX = 30;

/**
 * The most stars a room earns on one UTC day (R3: nobody can farm the sky): what a world gets unless `KS_ROOMS_STARS_PER_DAY` says
 * another, and the most it may say. The API and the worker read the same numbers, so a star is capped the same wherever it is earned.
 */
export const ROOM_STARS_PER_DAY_DEFAULT = 3;
export const ROOM_STARS_PER_DAY_MAX = 50;
/** The longest note a resident writes about a find, in characters: one or two sentences. */
export const ROOM_FIND_NOTE_MAX_CHARS = 280;
/** The longest memory, in characters: a few short lines. */
export const ROOM_MEMORY_MAX_CHARS = 600;

/** A member as a post and the live strip name them: their public profile, and whether it is the reader. */
export const RoomFeedPersonSchema = z.strictObject({
  kind: z.literal('person'),
  person: PublicPersonRefSchema,
  you: z.boolean(),
});
export type RoomFeedPerson = z.infer<typeof RoomFeedPersonSchema>;

/**
 * Read the room's Feed. `sort` is Hot unless the member asks for another; `window` only matters for Top and is a week unless
 * asked (D-274). Reading is not an event: it creates no evidence.
 */
export const ReadRoomFeedSchema = z.strictObject({
  ...Read,
  roomId: UuidSchema,
  sort: RoomFeedSortSchema.optional(),
  window: RoomFeedWindowSchema.optional(),
});

/** What every post in the Feed says of itself: where it opens, when, how much talk and what people's votes made of it. */
const FeedPostBase = {
  discussionId: UuidSchema,
  postedAt: z.iso.datetime(),
  /** Messages shown after the post's own first one: what people and residents said under it. */
  replies: Counter,
  /** People's votes on it: a number, never who (D-273). Residents cannot vote and are not counted. */
  votes: Counter,
  /** The reader voted on it. Told to the reader only. */
  youVoted: z.boolean(),
  /** The reader may vote on it: not their own post. */
  canVote: z.boolean(),
};

/**
 * A find by a resident: the discussion it opens, who posted it, the library asset it is about (the card the
 * member opens) and the short note. For a reader whose AI level is Quieter the note is held back (`folded`), and it is one tap away.
 * A find always has a card, because a find without a real asset is never made; a card whose asset was since withdrawn says so
 * (`unavailable`).
 */
export const RoomFeedFindSchema = z
  .strictObject({
    kind: z.literal('find'),
    ...FeedPostBase,
    author: AiAuthorSchema,
    content: ConversationContentProjectionSchema,
    note: z.string().min(1).max(ROOM_FIND_NOTE_MAX_CHARS).optional(),
    folded: z.literal(true).optional(),
  })
  .refine((post) => (post.note === undefined) === (post.folded === true));
export type RoomFeedFind = z.infer<typeof RoomFeedFindSchema>;

/**
 * A member's post (v3 R-8b): their headline and words, and one link, a library asset (the card the member opens) or a source (a
 * plain address, shown as a plain link and never previewed). It is the member's own, so it is never folded or hidden by the AI level.
 */
export const RoomFeedPersonPostSchema = z.strictObject({
  kind: z.literal('post'),
  ...FeedPostBase,
  author: RoomFeedPersonSchema,
  title: z.string().min(1).max(ROOM_POST_TITLE_MAX_CHARS),
  words: z.string().min(1).max(ROOM_POST_WORDS_MAX_CHARS),
  link: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('content'), content: ConversationContentProjectionSchema }),
    z.strictObject({ kind: z.literal('source'), source: RoomSourceSchema }),
  ]),
});
export type RoomFeedPersonPost = z.infer<typeof RoomFeedPersonPostSchema>;

/** One post of the Feed: a resident's find or a member's own post. Votes come from people alone. */
export const RoomFeedPostSchema = z.discriminatedUnion('kind', [RoomFeedFindSchema, RoomFeedPersonPostSchema]);
export type RoomFeedPost = z.infer<typeof RoomFeedPostSchema>;

/**
 * A resident's profile (T3 "Nova's profile", v3 R-8b, D-277): who made it, what it cares about, how long it has lived in the room, when
 * it last spoke and when it may next post, and its latest posts. Every word of it comes from the product's own catalogue or from the
 * room's ledger, so nothing is a model's. `nextAfter` is only a time still ahead; a resident that is free to post has none. For a
 * reader whose AI is Off, `lastAt`, `nextAfter` and `recent` are left out (D-249, D-276).
 */
export const RoomResidentProfileSchema = z.strictObject({
  residentId: ResidentIdSchema,
  role: ResidentRoleSchema,
  madeBy: z.literal('KnowScroll'),
  caresAbout: z.array(z.string().min(1).max(40)).min(1).max(4),
  /** When the room it lives in was made. */
  roomSince: z.iso.datetime(),
  /** The last time it spoke in this room. */
  lastAt: z.iso.datetime().optional(),
  nextAfter: z.iso.datetime().optional(),
  recent: z
    .array(
      z.strictObject({
        discussionId: UuidSchema,
        /** The first message of the post, for a report. */
        messageId: UuidSchema,
        title: z.string().min(1).max(80),
        postedAt: z.iso.datetime(),
      }),
    )
    .max(3),
});
export type RoomResidentProfile = z.infer<typeof RoomResidentProfileSchema>;

/**
 * What the room's residents remember about it: a few short lines derived from what members discussed, naming no member (code
 * refuses a text with a member's name or handle in it) and never from a member who keeps their messages out of what AI reads.
 * It goes (`none`) when a message it read is removed, kept out or deleted, and is written again from what is left.
 */
export const RoomMemorySchema = z.discriminatedUnion('state', [
  z.strictObject({ state: z.literal('none') }),
  z.strictObject({
    state: z.literal('ready'),
    text: z.string().min(1).max(ROOM_MEMORY_MAX_CHARS),
  }),
]);
export type RoomMemory = z.infer<typeof RoomMemorySchema>;

/** The caps on what residents post on their own, as the rules in force say them (D-248). */
export const RoomFeedLimitsSchema = RoomLimitsSchema.shape.feed;

/**
 * The room's Feed for a member: the newest finds, the residents who post them, what the residents remember and the rules they
 * post by. The reader's own AI level shapes it: Off lists no find at all (`posts` is empty and `aiLevel` says why).
 * Members only; a stranger gets the same `unavailable` as for a room that is not there. Reads create no evidence.
 */
export const RoomFeedSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  z.strictObject({
    ...ScopedRead,
    status: z.literal('ready'),
    roomId: UuidSchema,
    /** The room's name, for a resident's profile ("Lives in Space room since 2 Oct"). */
    roomName: RoomName,
    /** The room's face, so a post and a profile wear the marks of this room's residents (D-170). */
    identity: RoomIdentitySchema,
    /** How the posts are ordered, as the server applied it: Hot by default, and for Top the window it counted. */
    sort: RoomFeedSortSchema,
    window: RoomFeedWindowSchema,
    posts: z.array(RoomFeedPostSchema).max(ROOM_FEED_POSTS_MAX),
    /** The reader may post to the Feed now: the room is open and they have posts left today. */
    canPost: z.boolean(),
    residents: z.array(RoomInhabitantSchema).max(4),
    /** One profile for each resident, in the order of `residents`. */
    profiles: z.array(RoomResidentProfileSchema).max(4),
    memory: RoomMemorySchema,
    aiLevel: RoomAiLevelSchema,
    limits: RoomFeedLimitsSchema,
  }),
]);
export type RoomFeed = z.infer<typeof RoomFeedSchema>;

export const ReadRoomSchema = z.strictObject({ ...Read, roomId: UuidSchema });
export const RoomViewSchema = z.discriminatedUnion('status', [
  /** Not a room the caller may see: unknown, closed to outsiders, or an ended account. One shape for all. */
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  /** A room the caller has not joined: who it is for, the rules, and what holds them back, if anything. */
  z.strictObject({
    ...ScopedRead,
    status: z.literal('preview'),
    room: RoomSummarySchema,
    guidelines: z.string().min(1).max(600).optional(),
    hasModerator: z.boolean(),
    inhabitants: z.array(RoomInhabitantSchema).max(4),
    /** The pinned discussion's title, when a moderator pinned one. */
    pinned: DiscussionTitle.optional(),
    /** Who made the room, for a private room: an invited person is told whose it is. */
    maker: PublicPersonRefSchema.optional(),
    invited: z.boolean(),
    join: z.discriminatedUnion('allowed', [
      z.strictObject({ allowed: z.literal(true) }),
      z.strictObject({ allowed: z.literal(false), reason: RoomJoinBlockSchema }),
    ]),
  }),
  z.strictObject({
    ...ScopedRead,
    status: z.literal('member'),
    room: RoomSummarySchema,
    role: RoomRoleSchema,
    guidelines: z.string().min(1).max(600).optional(),
    hasModerator: z.boolean(),
    inhabitants: z.array(RoomInhabitantSchema).max(4),
    /** The room's General: where a member lands. It is not in `discussions`. */
    general: RoomDiscussionSummarySchema,
    /** The other discussions: pinned first, then newest activity. A paused room can still be read. */
    discussions: z.array(RoomDiscussionSummarySchema).max(DISCUSSIONS_LISTED_MAX),
    canPost: z.boolean(),
    /** The caller's own settings in this room. */
    you: RoomYouSchema,
    /** Who has the room open now. Never an AI inhabitant, never a person the caller has blocked. */
    here: RoomHereSchema,
    /** How many current members the room has, for the room menu. */
    memberTotal: Counter,
    /** For an engine room: how many readers it was made for ("Room opened · made for 5 readers"). Absent in any other room. */
    madeFor: z.number().int().min(1).max(20).optional(),
    /** When the newest visible message **a person** wrote was sent, anywhere in the room; absent while no person has written (D-243). */
    lastMessageAt: z.iso.datetime().optional(),
    /** The bounds on what the room's AI may do, for the room menu. Absent in a room that has no AI (a private room). */
    limits: RoomLimitsSchema.optional(),
    /** The room's residents have spent the day's budget and speak unprompted nowhere until it is over: "Residents are resting today". Absent otherwise. */
    residentsResting: z.literal(true).optional(),
    /** Who looks after a private room (its maker, or the member the role passed to); absent in any other kind of room. */
    maker: PublicPersonRefSchema.optional(),
    /** For a private room: whether any member may invite (the maker always may). Absent in any other room. */
    invitesOpen: z.boolean().optional(),
    /** For the maker of a private room only: how many invite links the room has that work now. Absent for every other member and room. */
    activeLinks: Counter.optional(),
    /** A resident's welcome, until the member has read the AI notice. */
    welcome: RoomWelcomeSchema.optional(),
    /** A resident's "while you were away", for a member who came back after a long absence. */
    away: RoomAwaySchema.optional(),
    /** The room's sky: stars lit, the constellation and its name (D-174). */
    sky: RoomSkySchema,
    /** Whether a Reel can be watched together, or one is on (v3 R-10). Absent when the room's topic has no Reel. Names no person and no number. */
    watch: RoomWatchStripSchema.optional(),
    /** Questions waiting for a person, and the caller's own that a person answered (v3 R-7). Absent when both are none. */
    questions: RoomQuestionsSchema.optional(),
  }),
]);
export type RoomView = z.infer<typeof RoomViewSchema>;
export type RoomReports = z.infer<typeof RoomReportsSchema>;

// --- Membership -----------------------------------------------------------------------------

export const JoinRoomSchema = z.strictObject({ ...Command, roomId: UuidSchema });
export const RoomJoinAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.join'),
  roomId: UuidSchema,
  role: RoomRoleSchema,
});
export const LeaveRoomSchema = z.strictObject({ ...Command, roomId: UuidSchema });
export const RoomLeaveAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.leave'),
  roomId: UuidSchema,
});
/** A member invites a current friend into the room. It names no one else and joins no one by itself. */
export const InviteToRoomSchema = z.strictObject({ ...Command, roomId: UuidSchema, friendPersonId: UuidSchema });
export const RoomInviteAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.invite'),
  roomId: UuidSchema,
});

/** Moderator actions on the room itself. Each is checked against the caller's current role. */
export const RoomModerationActionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('pause') }),
  z.strictObject({ kind: z.literal('resume') }),
  /** Removes a person from the room. They can read nothing more and cannot join again. */
  z.strictObject({ kind: z.literal('remove_member'), personId: UuidSchema }),
]);
export const ModerateRoomSchema = z.strictObject({
  ...Command,
  roomId: UuidSchema,
  action: RoomModerationActionSchema,
});
export const RoomModerationAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.moderate'),
  roomId: UuidSchema,
  action: z.enum(['pause', 'resume', 'remove_member']),
});

// --- Private rooms --------------------------------------------------------------------------

/** What `KS_ROOMS_PRIVATE_MAX_MEMBERS` is when a world sets nothing: the most people one private room holds. */
export const ROOM_PRIVATE_MEMBERS_DEFAULT = 20;
/** The highest a world may set `KS_ROOMS_PRIVATE_MAX_MEMBERS` to. */
export const ROOM_PRIVATE_MEMBERS_MAX = 100;
/** What `KS_ROOMS_PRIVATE_PER_MAKER` is when a world sets nothing: the most private rooms one person may make. */
export const ROOM_PRIVATE_PER_MAKER_DEFAULT = 5;
/** The highest a world may set `KS_ROOMS_PRIVATE_PER_MAKER` to. */
export const ROOM_PRIVATE_PER_MAKER_MAX = 50;

/** A private room's name: anything of one to eighty characters once trimmed, but no control characters. */
const PrivateRoomName = z.string().trim().min(1).max(80).refine(isPublicLabel);

/**
 * A private room's look: a kit of the closed vocabulary. Its palette must read (the same contrast rule as every room), and the
 * server refuses a palette that does not. The two residents' skins are part of a kit and are never shown in a private room.
 */
const PrivateRoomLook = RoomKitDraftSchema;

/**
 * Makes a private room for friends: the caller becomes its maker and its first member, the named friends are invited (each must
 * be a current friend of the caller), and the room starts with an empty General. No topic and no AI. A person may make a limited
 * number of rooms (`limit_reached` is the refusal), and a room holds a limited number of people.
 */
export const CreatePrivateRoomSchema = z.strictObject({
  ...Command,
  name: PrivateRoomName,
  look: PrivateRoomLook,
  friendPersonIds: z
    .array(UuidSchema)
    .max(ROOM_PRIVATE_MEMBERS_MAX - 1)
    .refine((ids) => new Set(ids).size === ids.length),
});
export const PrivateRoomCreationSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.create-private'),
  roomId: UuidSchema,
});
/** The maker renames the room. */
export const RenameRoomSchema = z.strictObject({ ...Command, roomId: UuidSchema, name: PrivateRoomName });
export const RoomRenameAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.rename'),
  roomId: UuidSchema,
});
/** The maker changes the room's look. */
export const SetRoomLookSchema = z.strictObject({ ...Command, roomId: UuidSchema, look: PrivateRoomLook });
export const RoomLookAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.look'),
  roomId: UuidSchema,
});
/** The maker turns invitations by other members on or off. The same value again is accepted. */
export const SetInvitesOpenSchema = z.strictObject({ ...Command, roomId: UuidSchema, open: z.boolean() });
export const RoomInvitesOpenAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.invites-open'),
  roomId: UuidSchema,
  open: z.boolean(),
});
/** The maker removes a person from the room. They can read nothing more and cannot join again, by invitation or by link. */
export const RemoveRoomMemberSchema = z.strictObject({ ...Command, roomId: UuidSchema, personId: UuidSchema });
export const RoomMemberRemovalAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.remove-member'),
  roomId: UuidSchema,
});

// --- Invite links ---------------------------------------------------------------------------

/** The most faces a link's preview shows: the people already inside, whom the holder may know. */
export const ROOM_LINK_FACES_MAX = 3;

/**
 * A private room's invite link secret. A bearer capability: only sensitive JSON input and the one answer that first makes it may carry it,
 * and nothing may log it, put it in a path, a queue, a notice or an ordinary receipt. Only its SHA-256 is stored.
 */
export const RoomLinkTokenSchema = z.string().regex(/^ksri_[A-Za-z0-9_-]{43}$/);

/**
 * A member makes the room's invite link (any member while invites are on, the maker always). It replaces the link there was, which
 * stops working at once. The link lasts `KS_ROOMS_INVITE_LINK_DAYS` (seven by default).
 */
export const CreateRoomLinkSchema = z.strictObject({ ...Command, roomId: UuidSchema });
/** What is kept of making a link: which link and until when, never the secret. */
export const RoomLinkAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.link-create'),
  roomId: UuidSchema,
  linkId: UuidSchema,
  expiresAt: z.iso.datetime(),
});
/**
 * Only the acceptance is durable. The first answer delivers the secret, once: the same command again, or a later read, never does,
 * so a lost answer means taking the link back and making a new one, never a second copy of the old secret.
 */
export const CreateRoomLinkResultSchema = z
  .strictObject({
    acceptance: RoomLinkAcceptanceSchema,
    delivery: z.discriminatedUnion('status', [
      z.strictObject({ status: z.literal('available'), token: RoomLinkTokenSchema }),
      z.strictObject({ status: z.literal('unavailable') }),
    ]),
  })
  .refine((result) => !result.acceptance.replayed || result.delivery.status === 'unavailable');
/** The maker, or the member who made the link, takes the room's active link back. It stops working at once. */
export const RevokeRoomLinkSchema = z.strictObject({ ...Command, roomId: UuidSchema });
export const RoomLinkRevocationSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.link-revoke'),
  roomId: UuidSchema,
});

/** What the page of a link reads before the holder decides. The secret goes in the body, never in a path. */
export const ResolveRoomLinkSchema = z.strictObject({ ...Read, token: RoomLinkTokenSchema });
/**
 * What a valid link shows its holder: the room's name and look, the person who made the link, up to three people already inside and how
 * many are. Every other case (no such link, one that ended or ran out, a room that is gone, a person the holder blocked or who blocked
 * them, a holder who was removed) is the same `unavailable`, so the answer cannot be used to find out which links exist. It names no
 * room ID: the holder has joined nothing yet.
 */
export const RoomLinkPreviewSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  z.strictObject({
    ...ScopedRead,
    status: z.literal('available'),
    name: RoomName,
    identity: RoomIdentitySchema,
    /** Who made the link: "<maker> invited you". */
    maker: PublicPersonRefSchema,
    faces: z.array(PublicPersonRefSchema).max(ROOM_LINK_FACES_MAX),
    memberCount: Counter,
  }),
]);
export type RoomLinkPreview = z.infer<typeof RoomLinkPreviewSchema>;

/**
 * Joins a private room with a link's secret. Joining also sends the person who made the link a friend request when the two are not
 * friends and nothing stands between them. A person who is a member already, or who made the link, is accepted and nothing changes.
 */
export const JoinRoomByLinkSchema = z.strictObject({ ...Command, token: RoomLinkTokenSchema });
export const RoomLinkJoinAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.link-join'),
  roomId: UuidSchema,
  /** False when the person was in the room already (or made the link): nothing changed. */
  joined: z.boolean(),
});
/**
 * A person who holds a real link is told exactly why it did not let them in: it ran out, it was taken back, or the room is full.
 * Nothing else is said (a block, a removal, a deleted room and a person with no sharing profile are the closed problem `unavailable`).
 * Nothing was written.
 */
export const RoomLinkJoinRefusalSchema = z.strictObject({
  version: Version,
  scope: ConversationScopeSchema,
  commandId: CommandIdSchema,
  outcome: z.literal('refused'),
  reason: z.enum(['link_expired', 'link_revoked', 'room_full']),
});
export const JoinRoomByLinkResultSchema = z.discriminatedUnion('outcome', [
  RoomLinkJoinAcceptanceSchema,
  RoomLinkJoinRefusalSchema,
]);
export type JoinRoomByLinkResult = z.infer<typeof JoinRoomByLinkResultSchema>;

/**
 * The maker deletes the room. It disappears for every member at once; a background job then deletes its rows. The same command
 * again is accepted while the room is there to answer it, and a second delete of a room that has gone is `unavailable`.
 */
export const DeleteRoomSchema = z.strictObject({ ...Command, roomId: UuidSchema });
export const RoomDeletionAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.delete'),
  roomId: UuidSchema,
});

/**
 * Changes the caller's own settings in a room: the AI level, whether their messages are kept out of what AI
 * reads, what they are told about the room inside the app, and that they have read the AI notice. Each field is optional and the same value again is accepted, so a
 * retry or a second tap is harmless. At least one field is required.
 */
export const SetRoomPreferencesSchema = z
  .strictObject({
    ...Command,
    roomId: UuidSchema,
    aiLevel: RoomAiLevelSchema.optional(),
    keepOut: z.boolean().optional(),
    /** What they want to be told about this room inside the app. */
    notify: RoomNotifySchema.optional(),
    /** Only ever `true`: an acknowledged notice is not taken back. */
    noticeSeen: z.literal(true).optional(),
  })
  .refine(
    (command) =>
      command.aiLevel !== undefined ||
      command.keepOut !== undefined ||
      command.notify !== undefined ||
      command.noticeSeen === true,
  );
export const RoomPreferencesAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.preferences'),
  roomId: UuidSchema,
  you: RoomYouSchema,
});

/**
 * Says whether the caller has the room open (`here`) or has left it (`away`). A device sends `here` when it opens a
 * room and every `ROOM_PRESENCE_BEAT_MS` while the room is visible, and `away` when it closes it; a lease that is
 * not renewed ends on its own after `ROOM_PRESENCE_LEASE_MS`. Not a command: there is no receipt, a repeat changes
 * nothing, and a person who is not a member is told the room is unavailable.
 */
export const SetRoomPresenceSchema = z.strictObject({
  version: Version,
  roomId: UuidSchema,
  state: z.enum(['here', 'away']),
});
export const RoomPresenceAckSchema = z.strictObject({
  version: Version,
  scope: ConversationScopeSchema,
  roomId: UuidSchema,
  state: z.enum(['here', 'away']),
});

// --- Discussions and messages ---------------------------------------------------------------

const MessageIdentity = { messageId: UuidSchema, sequence: Revision };
export const RoomAuthorSchema = z.discriminatedUnion('kind', [PublicPersonRefSchema, AiAuthorSchema]);
export type RoomAuthor = z.infer<typeof RoomAuthorSchema>;

/** What a member asked that a resident's message answers: the kind, who asked and which message it was about (D-167). */
export const RoomMessageAskSchema = z.strictObject({
  kind: RoomAskKindSchema,
  /** Absent once the asker's account was deleted, and when the reader has blocked them. */
  by: PublicPersonRefSchema.optional(),
  /** The message the ask pointed at, when it pointed at one. */
  about: UuidSchema.optional(),
});
export type RoomMessageAsk = z.infer<typeof RoomMessageAskSchema>;

/** The most people one kind of reaction lists on a message of a room: the pill counts these, and a room can be much larger than a chat. */
export const ROOM_REACTION_PEOPLE_MAX = 50;
/** One kind of reaction on a message, as the reader sees it: the people who put it there (never anyone the reader blocked) and whether the reader is one. Only people react. */
export const RoomReactionSchema = z.strictObject({
  kind: MessageReactionKindSchema,
  mine: z.boolean(),
  people: z.array(PublicPersonRefSchema).min(1).max(ROOM_REACTION_PEOPLE_MAX),
});
/** Each kind at most once, in the order of `MESSAGE_REACTION_KINDS`; a message with none omits the field. */
export const RoomReactionsSchema = z
  .array(RoomReactionSchema)
  .min(1)
  .max(MESSAGE_REACTION_KINDS.length)
  .refine((items) => new Set(items.map((item) => item.kind)).size === items.length);

/**
 * The message a reply answers, in the same discussion. The original may be a person's or a resident's, so its author is a
 * `RoomAuthor`. It reads `unavailable` once the original was removed, its author's account was deleted, or the reader
 * blocked its author. A client that holds the original itself prefers what it holds.
 */
export const RoomMessageQuoteSchema = z.strictObject({
  messageId: UuidSchema,
  sequence: Revision,
  original: z.discriminatedUnion('status', [
    z.strictObject({
      status: z.literal('available'),
      author: RoomAuthorSchema,
      /** The first words of a text message or a card's note; empty for a card without a note. */
      preview: z.string().max(160),
    }),
    z.strictObject({ status: z.literal('unavailable') }),
  ]),
});
export type RoomMessageQuote = z.infer<typeof RoomMessageQuoteSchema>;

/** The most mentions one message carries. */
export const ROOM_MENTIONS_MAX = 10;
const MentionPlace = {
  /** Where the `@` is in the message text, in UTF-16 code units. */
  start: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  /** The `@` and the name together, in UTF-16 code units. */
  length: z.number().int().min(2).max(41),
};
/**
 * A person or a resident the server checked and stored as named by a message (at send time, against the room's members and
 * cast). Anything else in the text stays plain words. The text itself holds the handle or the name; a client draws the span as a chip.
 */
export const RoomMentionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('person'), person: PublicPersonRefSchema, ...MentionPlace }),
  z.strictObject({ kind: z.literal('resident'), resident: AiAuthorSchema, ...MentionPlace }),
]);
export type RoomMention = z.infer<typeof RoomMentionSchema>;

/** A topic named by a card in the discussion it began from: its title and tag. Its figures are the room list's. */
export const RoomTopicCardSchema = z.strictObject({
  discussionId: UuidSchema,
  title: DiscussionTitle,
  tag: RoomTopicTagSchema.optional(),
});

export const RoomMessageSchema = z.discriminatedUnion('status', [
  z.strictObject({
    ...MessageIdentity,
    status: z.literal('available'),
    author: RoomAuthorSchema,
    recordedAt: z.iso.datetime(),
    body: z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('text'), text: ConversationTextSchema }),
      z.strictObject({ kind: z.literal('topic'), topic: RoomTopicCardSchema }),
      z.strictObject({
        kind: z.literal('content'),
        content: ConversationContentProjectionSchema,
        note: ConversationTextSchema.optional(),
      }),
      z.strictObject({
        kind: z.literal('snippet'),
        snippet: SnippetCardSchema,
        note: ConversationTextSchema.optional(),
      }),
    ]),
    /** Present exactly when the author is an AI inhabitant. */
    suggestion: AiContributionKindSchema.optional(),
    /**
     * Present when a resident spoke on its own, and says why. A resident that answered an ask has none. A
     * reader whose AI level is Off receives `muted` instead.
     */
    trigger: RoomSpeechTriggerSchema.optional(),
    /** Present on a resident's message that answered a member's ask; a resident that spoke on its own has `trigger` instead. */
    ask: RoomMessageAskSchema.optional(),
    /** The reader's AI level is Quieter and this is a resident speaking on its own: show one line, the words on request. */
    folded: z.literal(true).optional(),
    /** The reader marked this message Useful. No count is ever sent with a message, and an author is never told who marked theirs. */
    usefulByYou: z.literal(true).optional(),
    /** This answer earned the room a star, and it was the `place`th of its constellation (R3 F4, D-346). */
    star: RoomMessageStarSchema.optional(),
    /**
     * The reader is a moderator who has blocked the author. A block collapses the author's words for the
     * reader (`blocked`), but a moderator must still be able to moderate them, so the words are sent and
     * the client keeps them collapsed until the moderator chooses to show them.
     */
    blockedByYou: z.literal(true).optional(),
    /** The reactions on it, without anyone the reader blocked. A message with none omits the field. */
    reactions: RoomReactionsSchema.optional(),
    /** The message it answers; present only on a reply. */
    replyTo: RoomMessageQuoteSchema.optional(),
    /** The people and residents its text names, as the server checked them, in text order; absent when it names none. */
    mentions: z.array(RoomMentionSchema).min(1).max(ROOM_MENTIONS_MAX).optional(),
    /** On a card of a library Scroll that a Reel may be made of: what the room can do about it, or how the ask stands (v6 5.7). */
    reel: RoomReelStateSchema.optional(),
    /** The text names the reader (another person's message, whose author the reader has not blocked): the screen tints it "Mentions you". */
    mentionsYou: z.literal(true).optional(),
  }),
  /**
   * A card the Reel queue posted (v6 5.7): the Reel somebody asked for, or "could not make this one". It has no author and no words,
   * and nobody can reply to it or react to it. `askedBy` is present only while the asker has an account, is in the room and is not
   * blocked by the reader.
   */
  z.strictObject({
    ...MessageIdentity,
    status: z.literal('reel_card'),
    recordedAt: z.iso.datetime(),
    card: RoomReelCardSchema,
    askedBy: PublicPersonRefSchema.optional(),
  }),
  /** A moderator removed it. It keeps its place; a moderator can restore it. */
  z.strictObject({ ...MessageIdentity, status: z.literal('removed') }),
  /** Written by someone the reader has blocked: collapsed for the reader, shown as usual to everyone else (D-051). */
  z.strictObject({ ...MessageIdentity, status: z.literal('blocked') }),
  /**
   * A resident spoke on its own and the reader's AI level is Off: the words are not sent. It keeps its place and
   * number, and a screen draws nothing for it.
   */
  z.strictObject({ ...MessageIdentity, status: z.literal('muted') }),
  /** The author's account was deleted. */
  z.strictObject({ ...MessageIdentity, status: z.literal('unavailable') }),
]);
export type RoomMessage = z.infer<typeof RoomMessageSchema>;
const Messages = z
  .array(RoomMessageSchema)
  .max(50)
  .refine(
    (items) =>
      new Set(items.map((item) => item.messageId)).size === items.length &&
      items.every((item, index) => index === 0 || item.sequence > items[index - 1]!.sequence),
  );

/** Starts a discussion: about nothing in particular, about a Reel or Scroll, or from a card in another discussion of the room. */
export const StartDiscussionSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('topic'),
    title: DiscussionTitle,
    tag: RoomTopicTagSchema.optional(),
    /** Two sides and a close time: required for the tag `debate` and refused for any other (D-176). */
    debate: NewDebateSchema.optional(),
  }),
  z.strictObject({ kind: z.literal('content'), root: ConversationContentRefSchema, title: DiscussionTitle.optional() }),
  /**
   * From a message of the room. A card for a Reel or Scroll starts a content thread about it; a message with words
   * starts a topic that begins with that message and leaves a card where it was (D-167).
   */
  z.strictObject({
    kind: z.literal('message'),
    discussionId: UuidSchema,
    messageId: UuidSchema,
    title: DiscussionTitle.optional(),
    tag: RoomTopicTagSchema.optional(),
  }),
]);
export const CreateDiscussionSchema = z.strictObject({ ...Command, roomId: UuidSchema, start: StartDiscussionSchema });
export const DiscussionCreationSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('discussion.create'),
  roomId: UuidSchema,
  discussionId: UuidSchema,
});

export const SendRoomBodySchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('text'), text: ConversationTextSchema }),
  z.strictObject({
    kind: z.literal('content'),
    target: ConversationContentRefSchema,
    note: ConversationTextSchema.optional(),
  }),
  z.strictObject({
    kind: z.literal('snippet'),
    target: ConversationContentRefSchema,
    anchor: SnippetAnchorSchema,
    note: ConversationTextSchema.optional(),
  }),
]);
export type SendRoomBody = z.infer<typeof SendRoomBodySchema>;
export const SendRoomMessageSchema = z
  .strictObject({
    ...Command,
    roomId: UuidSchema,
    discussionId: UuidSchema,
    body: SendRoomBodySchema,
    /** The message of this discussion this one answers. Only a text message can reply. */
    replyTo: UuidSchema.optional(),
  })
  .refine((command) => command.replyTo === undefined || command.body.kind === 'text');
export const RoomMessageAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('discussion.send'),
  roomId: UuidSchema,
  discussionId: UuidSchema,
  messageId: UuidSchema,
  messageSequence: Revision,
});

export const ReadDiscussionSchema = z.strictObject({
  ...Read,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  limit: Limit,
});

/** What the person can ask of an inhabitant right now. `resting` is the room's or the person's daily bound. */
export const RoomInhabitantStatusSchema = z.strictObject({
  residentId: ResidentIdSchema,
  role: ResidentRoleSchema,
  name: ResidentName,
  colour: ResidentColourSchema,
  label: z.string(),
  blurb: z.string().min(1).max(80),
  ask: z.enum(['available', 'preparing', 'resting', 'paused']),
});

export type RoomInhabitantStatus = z.infer<typeof RoomInhabitantStatusSchema>;

export const DiscussionViewSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  z
    .strictObject({
      ...ScopedRead,
      status: z.literal('ready'),
      room: RoomSummarySchema,
      role: RoomRoleSchema,
      /** The caller's own public profile, so a screen can set their messages apart. */
      you: PublicPersonRefSchema,
      discussion: z.strictObject({
        discussionId: UuidSchema,
        kind: RoomDiscussionKindSchema,
        title: DiscussionTitle,
        tag: RoomTopicTagSchema.optional(),
        pinned: z.boolean(),
        startedBy: PublicPersonRefSchema.optional(),
        /** The address a member's post cites in place of a library asset (v3 R-8b), shown as a plain link; erased with the account. */
        source: RoomSourceSchema.optional(),
        /** For a post of the Feed (a find or a member's post): what people's votes made of it, for the reader (D-273). */
        post: z.strictObject({ votes: Counter, youVoted: z.boolean(), canVote: z.boolean() }).optional(),
      }),
      /** The message a topic began from, as this reader may see it: its first item. Absent for any other discussion. */
      origin: RoomMessageSchema.optional(),
      /** The debate this topic is: its sides, when it closes and the reader's own vote. */
      debate: RoomDebateSchema.optional(),
      /** Present when the discussion is a content thread: the root, its episodes and the caller's own visited markers. */
      content: z
        .strictObject({
          root: ConversationContentProjectionSchema,
          sequence: z.discriminatedUnion('kind', [
            z.strictObject({ kind: z.literal('single') }),
            z.strictObject({ kind: z.literal('series'), total: z.number().int().min(1).max(99) }),
          ]),
          episodes: z.array(ThreadEpisodeSchema).min(1).max(99),
        })
        .optional(),
      canPost: z.boolean(),
      inhabitants: z.array(RoomInhabitantStatusSchema).max(4),
      /** The caller's own last ask that ended without a contribution, so the screen can say so. */
      yourAsk: z
        .strictObject({ residentId: ResidentIdSchema, outcome: z.enum(['nothing_to_add', 'could_not_answer']) })
        .optional(),
      latestMessageSequence: Counter,
      messages: Messages,
      limit: Limit,
      history: continuation(RoomHistoryCursorSchema),
      catchUpCursor: RoomChangesCursorSchema,
    })
    .refine(
      (view) =>
        view.messages.length <= view.limit &&
        (view.latestMessageSequence === 0
          ? view.messages.length === 0
          : view.messages.at(-1)?.sequence === view.latestMessageSequence),
    ),
]);
export type DiscussionView = z.infer<typeof DiscussionViewSchema>;

export const ReadDiscussionHistorySchema = z.strictObject({
  ...Read,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  limit: Limit,
  cursor: RoomHistoryCursorSchema,
});
export const DiscussionHistoryPageSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  z.strictObject({ ...ScopedRead, status: z.literal('refresh_required'), requestCursor: RoomHistoryCursorSchema }),
  z
    .strictObject({
      ...ScopedRead,
      status: z.literal('ready'),
      limit: Limit,
      requestCursor: RoomHistoryCursorSchema,
      messages: Messages,
      continuation: continuation(RoomHistoryCursorSchema),
    })
    .refine(
      (page) =>
        page.messages.length <= page.limit &&
        (page.continuation.kind !== 'more' || page.continuation.cursor !== page.requestCursor),
    ),
]);

export const ReadDiscussionChangesSchema = z.strictObject({
  ...Read,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  limit: Limit,
  cursor: RoomChangesCursorSchema,
});
export const DiscussionChangesPageSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  z.strictObject({ ...ScopedRead, status: z.literal('refresh_required'), requestCursor: RoomChangesCursorSchema }),
  z.strictObject({
    ...ScopedRead,
    status: z.literal('ready'),
    limit: Limit,
    requestCursor: RoomChangesCursorSchema,
    changes: z.array(z.strictObject({ changeSequence: Revision, message: RoomMessageSchema })).max(50),
    continuation: z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('more'), cursor: RoomChangesCursorSchema }),
      z.strictObject({ kind: z.literal('caught_up'), cursor: RoomChangesCursorSchema }),
    ]),
  }),
]);

/** Opens a snippet of a room discussion: where it points now (see the thread contract for the three answers). */
export const OpenRoomSnippetSchema = z.strictObject({
  ...Read,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  messageId: UuidSchema,
});
const OpenedContent = z.strictObject({
  kind: z.enum(['reel', 'scroll']),
  assetId: UuidSchema,
  assetRevision: Revision,
  title: z.string().min(1).max(240),
});
export const RoomSnippetOpeningSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  z.strictObject({
    ...ScopedRead,
    status: z.literal('ready'),
    content: OpenedContent,
    anchor: ResolvedSnippetAnchorSchema,
    mapped: z.boolean(),
    settingsReset: z.boolean(),
  }),
  z.strictObject({ ...ScopedRead, status: z.literal('changed'), current: OpenedContent }),
]);
export type RoomSnippetOpening = z.infer<typeof RoomSnippetOpeningSchema>;

// --- Moderation -----------------------------------------------------------------------------

/** Pins a discussion at the top of the room, or lets it go. A pin changes nobody's universe, player or evidence. */
export const PinDiscussionSchema = z.strictObject({
  ...Command,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  pinned: z.boolean(),
});
export const DiscussionPinAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('discussion.pin'),
  roomId: UuidSchema,
  discussionId: UuidSchema,
  pinned: z.boolean(),
});
/** Removes a message from view, or restores it. The message keeps its place and number. */
// --- Reports on room messages -----------------------------------------------------------------

export const ReadRoomReportsSchema = z.strictObject({ version: Version, readId: UuidSchema, roomId: UuidSchema });

/**
 * What a room's moderators may see of reports (P03, D-055): which messages in their room were reported,
 * why and when. Never who reported, what they wrote, or a report about the moderator's own message.
 * Reading it creates nothing and tells nobody.
 */
export const RoomReportsSchema = z.strictObject({
  version: Version,
  scope: ConversationScopeSchema,
  readId: UuidSchema,
  roomId: UuidSchema,
  /** Newest report first. */
  reports: z
    .array(
      z.strictObject({
        messageId: UuidSchema,
        discussionId: UuidSchema,
        discussionTitle: z.string().min(1).max(80),
        /** The message's number in its discussion. */
        sequence: Revision,
        /** How many different people reported it. */
        count: z.number().int().min(1),
        categories: z.array(AbuseCategorySchema).min(1).max(7),
        /** The start of the UTC day of the newest report: the day, never the time. */
        lastReportedAt: z.iso.datetime(),
      }),
    )
    .max(50),
});

export const HideRoomMessageSchema = z.strictObject({
  ...Command,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  messageId: UuidSchema,
  hidden: z.boolean(),
});
export const RoomMessageHidingAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('discussion.hide'),
  roomId: UuidSchema,
  discussionId: UuidSchema,
  messageId: UuidSchema,
  hidden: z.boolean(),
});

// --- Stations on the map --------------------------------------------------------------------

/**
 * The room stations of the caller's own map (U01, U02): a room whose topic is a system (or a planet)
 * the caller's Geography has established, placed beside that place. A placement is personal (the same
 * room can sit beside different places on different maps) and is not membership: it exists because
 * the person's own map holds the topic, and it says nothing about who is in the room. No answer
 * counts members or shows who is online.
 */
export const ReadRoomStationsSchema = z.strictObject({ ...Read });
export const RoomStationSchema = z.strictObject({
  room: RoomSummarySchema,
  /** `none` is an outsider: the station opens the room's preview. */
  standing: z.enum(['member', 'moderator', 'invited', 'none']),
  /** The caller's own objects the station sits beside: always a system, and the planet when the topic is one. */
  placement: z.strictObject({ systemId: UuidSchema, planetId: UuidSchema.optional() }),
  /**
   * The room's sky, for a member or moderator of the room only (D-174): stars lit, whether a constellation is finished and
   * its name. Room-level facts that name no person; an outsider's station carries none.
   */
  sky: RoomSkySchema.optional(),
  /**
   * What is on in the room (D-178, D-268), for a member or moderator only: a Reel watched together. The station says so on their
   * map. A room's activity is not shown to people who have not joined it. Names no person and no number.
   */
  live: z.enum(['reel']).optional(),
});
export type RoomStation = z.infer<typeof RoomStationSchema>;
export const RoomStationsSchema = z.strictObject({
  ...ScopedRead,
  status: z.literal('ready'),
  stations: z.array(RoomStationSchema).max(100),
});

// --- AI inhabitants -------------------------------------------------------------------------

/**
 * Asks a labelled AI inhabitant to contribute to a discussion. The answer is a queued request: the
 * contribution, if any, arrives later as an ordinary message the discussion reads. A plain ask names the
 * resident (`residentId`); a challenge, the other side or an ask about a message names the message (`about`),
 * and the kind decides the resident: the Skeptic tests or argues against it, the Explainer answers it. The ask is
 * bounded per person and hour and per room and day, apart from the unprompted caps; nothing an inhabitant says
 * starts production.
 */
export const AskInhabitantSchema = z
  .strictObject({
    ...Command,
    roomId: UuidSchema,
    discussionId: UuidSchema,
    residentId: ResidentIdSchema.optional(),
    about: z.strictObject({ kind: z.enum(['challenge', 'other_side', 'about']), messageId: UuidSchema }).optional(),
  })
  .refine((command) => (command.residentId === undefined) !== (command.about === undefined));
export const InhabitantAskAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('inhabitant.ask'),
  roomId: UuidSchema,
  discussionId: UuidSchema,
  residentId: ResidentIdSchema,
  kind: RoomAskKindSchema,
});

// --- Topics and Useful ----------------------------------------------------------------------

/** How the list of topics is ordered: pinned ones first, then Hot (a code formula), the newest, or those no one else has answered. */
export const RoomTopicSortSchema = z.enum(['hot', 'new', 'unanswered']);
export type RoomTopicSort = z.infer<typeof RoomTopicSortSchema>;

/** A room's topics as a forum list (R3 B2). Reading it creates nothing and tells nobody. */
export const ReadRoomTopicsSchema = z.strictObject({
  ...Read,
  roomId: UuidSchema,
  sort: RoomTopicSortSchema,
  tag: RoomTopicTagSchema.optional(),
});
/**
 * A topic in the list: the discussion's own summary, how many people marked answers in it Useful, and whether anyone
 * but its starter has spoken in it. `usefulCount` is the only count of Useful marks any answer carries: it sits on a
 * topic of the list and on nothing a message's author reads.
 */
export const RoomTopicItemSchema = RoomDiscussionSummarySchema.extend({
  usefulCount: Counter,
  answered: z.boolean(),
});
export type RoomTopicItem = z.infer<typeof RoomTopicItemSchema>;
export const RoomTopicsSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  z.strictObject({
    ...ScopedRead,
    status: z.literal('ready'),
    roomId: UuidSchema,
    sort: RoomTopicSortSchema,
    canPost: z.boolean(),
    topics: z.array(RoomTopicItemSchema).max(DISCUSSIONS_LISTED_MAX),
  }),
]);

// --- The channel list, the people and the read mark (Rooms v6, v5 layout) ------------------------

/** The most threads the channel list names itself; the rest are one tap away on the full thread page. */
export const ROOM_THREADS_LISTED_MAX = 6;
/**
 * A room of at most this many members lists them by name, with when each was last here. Engine rooms hold four to eight and
 * private rooms twenty; a bigger room (an older public one) still says who is here now and never lists the others.
 */
export const ROOM_MEMBERS_LISTED_MAX = 20;

/**
 * What a row of the channel list is: General, the Feed, a topic a moderator pinned (a channel of its own), or a thread (a Scroll's
 * thread, a question, a debate, any other topic). It decides the row's icon and the one small line under its name.
 */
export const RoomChannelKindSchema = z.enum(['general', 'feed', 'pinned', 'scroll', 'question', 'debate', 'topic']);
export type RoomChannelKind = z.infer<typeof RoomChannelKindSchema>;

/**
 * One row of the list. Every row has the same shape: what it is called, one small line of facts (never prose), and whether it holds
 * something the reader has not seen. `discussionId` is the discussion the row opens; for the Feed it is the newest post, which is
 * also the one to mark read (the Feed's own mark is the latest of the reader's marks on its posts).
 */
export const RoomChannelRowSchema = z.strictObject({
  discussionId: UuidSchema,
  kind: RoomChannelKindSchema,
  title: DiscussionTitle,
  /** A message from someone else, that the reader can see, came after what they last read (or after they joined, if they never opened it). */
  isNew: z.boolean(),
  /** The Scroll or Reel a thread hangs off, for its thumbnail. */
  root: ConversationContentProjectionSchema.optional(),
  lastActivityAt: z.iso.datetime(),
  /** Messages in it that are shown. Absent on the Feed, whose posts are not messages of one discussion. */
  replyCount: Counter.optional(),
  /** Who spoke (or, on the Feed, posted) last, as a name and whether it is a resident; absent when the reader blocked them. */
  lastReplyBy: z.strictObject({ name: z.string().min(1).max(80), ai: z.boolean() }).optional(),
  /** A question no person but its asker has answered yet. */
  waiting: z.literal(true).optional(),
  /** When a debate that is still open closes. */
  closesAt: z.iso.datetime().optional(),
});
export type RoomChannelRow = z.infer<typeof RoomChannelRowSchema>;

/** The Watch together session that is on, as the row at the top of the list. Names no person and no number. */
export const RoomChannelWatchSchema = z.strictObject({
  sessionId: UuidSchema,
  title: WatchReelSchema.shape.title,
  live: z.literal(true),
});
export type RoomChannelWatch = z.infer<typeof RoomChannelWatchSchema>;

export const ReadRoomChannelsSchema = z.strictObject({ ...Read, roomId: UuidSchema });
/**
 * The room's list of channels and threads, in the order the screen draws: a live Watch together row, then General, the Feed (only once
 * it holds a post the reader may see) and pinned topics, then the first threads by the Hot order. The full set of threads, with its
 * Hot, New and Unanswered sorts, is the topics list. Only a member reads it; everyone else gets the same answer as for a room that is
 * not there. Reading creates nothing and tells nobody.
 */
export const RoomChannelsSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  z.strictObject({
    ...ScopedRead,
    status: z.literal('ready'),
    roomId: UuidSchema,
    watch: RoomChannelWatchSchema.optional(),
    channels: z.array(RoomChannelRowSchema).max(DISCUSSIONS_LISTED_MAX),
    threads: z.strictObject({
      rows: z.array(RoomChannelRowSchema).max(ROOM_THREADS_LISTED_MAX),
      /** How many threads the room has (up to the most one read ranks), so "All N" can say it. */
      total: Counter,
    }),
  }),
]);
export type RoomChannels = z.infer<typeof RoomChannelsSchema>;

/**
 * How long ago someone was last here, in steps too coarse to read a timestamp off: hours today, last night, days, weeks, long ago.
 * The server picks the step; no answer carries the time.
 */
export const RoomLastHereSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('today_hours'), hours: z.number().int().min(1).max(23) }),
  z.strictObject({ kind: z.literal('last_night') }),
  z.strictObject({ kind: z.literal('days'), days: z.number().int().min(1).max(6) }),
  z.strictObject({ kind: z.literal('weeks'), weeks: z.number().int().min(1).max(4) }),
  z.strictObject({ kind: z.literal('long_ago') }),
]);
export type RoomLastHere = z.infer<typeof RoomLastHereSchema>;

export const ReadRoomMembersSchema = z.strictObject({ ...Read, roomId: UuidSchema });
/**
 * When a member joined an engine room ("joined Tuesday", Rooms v6 V6_P07), so strangers who were put together can tell who came when.
 * The people panel of an engine room carries it; no other kind of room does. A client says it coarsely (a weekday, or a date).
 */
const RoomJoinedAt = z.iso.datetime().optional();
/**
 * Who is in the room, for the people panel: who has it open now (the reader first), the other current members with how long ago they were
 * last here (only in a room of at most `ROOM_MEMBERS_LISTED_MAX` members), and the residents with their one-line role. A person the
 * reader blocked, a person with no public profile, and anyone who left or was removed are in none of the lists.
 */
export const RoomMembersSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  z.strictObject({
    ...ScopedRead,
    status: z.literal('ready'),
    roomId: UuidSchema,
    here: z.array(RoomFaceSchema.extend({ joinedAt: RoomJoinedAt })).max(ROOM_MEMBERS_LISTED_MAX),
    /** Absent in a room of more than `ROOM_MEMBERS_LISTED_MAX` members. `lastHere` is absent for a member who never opened the room. */
    notHere: z
      .array(
        z.strictObject({
          person: PublicPersonRefSchema,
          lastHere: RoomLastHereSchema.optional(),
          joinedAt: RoomJoinedAt,
        }),
      )
      .max(ROOM_MEMBERS_LISTED_MAX)
      .optional(),
    residents: z.array(RoomInhabitantSchema).max(4),
    /** How many current members the room has. */
    memberCount: Counter,
  }),
]);
export type RoomMembers = z.infer<typeof RoomMembersSchema>;

/**
 * The reader has looked at a discussion up to this message, so its dot goes. Private bookkeeping: no receipt, nothing announced, and
 * the mark only ever moves forward, so the same call again, or an older one arriving late, changes nothing. A number beyond the newest
 * message counts as the newest, so a mark can never cover a message that does not exist yet.
 */
export const MarkRoomReadSchema = z.strictObject({
  version: Version,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  throughSequence: Revision,
});
export const RoomReadMarkSchema = z.strictObject({
  version: Version,
  scope: ConversationScopeSchema,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  /** Where the mark stands now. */
  readThroughSequence: Counter,
});

/**
 * Marks a message Useful, or takes the mark back (R3 B2). One mark per member per message, never on one's own message,
 * and there is no downvote. The same value again is accepted. It is conversation, never evidence.
 */
export const MarkUsefulSchema = z.strictObject({
  ...Command,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  messageId: UuidSchema,
  useful: z.boolean(),
});
export const UsefulAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('message.useful'),
  roomId: UuidSchema,
  discussionId: UuidSchema,
  messageId: UuidSchema,
  useful: z.boolean(),
  /** This mark earned the room a star, so the message now carries one (D-346). Absent otherwise, and on a replay. */
  star: z.literal(true).optional(),
});

/**
 * Puts one of the five reactions on a message of a discussion, or takes it off. The wanted state is the command, so a
 * repeat is accepted without a change. Only people react, and a member needs the standing to send. Conversation, never evidence.
 */
export const ReactToRoomMessageSchema = z.strictObject({
  ...Command,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  messageId: UuidSchema,
  kind: MessageReactionKindSchema,
  present: z.boolean(),
});
export const RoomReactionAcceptanceSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('message.react'),
  roomId: UuidSchema,
  discussionId: UuidSchema,
  messageId: UuidSchema,
  kind: MessageReactionKindSchema,
  present: z.boolean(),
  /** False when the reaction was already in the wanted state. */
  changed: z.boolean(),
});

/** The member has read their "while you were away"; it is not shown again. The same command again is accepted. */
export const DismissAwaySchema = z.strictObject({ ...Command, roomId: UuidSchema });
export const AwayDismissalSchema = z.strictObject({
  ...Receipt,
  operation: z.literal('room.away-dismiss'),
  roomId: UuidSchema,
});

/** The room, who is in it and what a member sets for themselves. */
export const roomsRoomContract = {
  list: roomsPost('/v1/rooms/list', ReadRoomListSchema, RoomListSchema),
  read: roomsPost('/v1/rooms/read', ReadRoomSchema, RoomViewSchema),
  join: roomsPost('/v1/rooms/join', JoinRoomSchema, RoomJoinAcceptanceSchema),
  leave: roomsPost('/v1/rooms/leave', LeaveRoomSchema, RoomLeaveAcceptanceSchema),
  invite: roomsPost('/v1/rooms/invite', InviteToRoomSchema, RoomInviteAcceptanceSchema),
  preferences: roomsPost('/v1/rooms/preferences', SetRoomPreferencesSchema, RoomPreferencesAcceptanceSchema),
  presence: roomsPost('/v1/rooms/presence', SetRoomPresenceSchema, RoomPresenceAckSchema),
  dismissAway: roomsPost('/v1/rooms/away/dismiss', DismissAwaySchema, AwayDismissalSchema),
  topics: roomsPost('/v1/rooms/topics/list', ReadRoomTopicsSchema, RoomTopicsSchema),
  channels: roomsPost('/v1/rooms/channels/read', ReadRoomChannelsSchema, RoomChannelsSchema),
  people: roomsPost('/v1/rooms/members/read', ReadRoomMembersSchema, RoomMembersSchema),
  moderate: roomsPost('/v1/rooms/moderate', ModerateRoomSchema, RoomModerationAcceptanceSchema),
  reports: roomsPost('/v1/rooms/reports', ReadRoomReportsSchema, RoomReportsSchema),
  stations: roomsPost('/v1/rooms/stations', ReadRoomStationsSchema, RoomStationsSchema),
};

/**
 * Private rooms: the maker's commands (a person makes one, renames it, changes its look, turns invites on or off, removes a person,
 * deletes it) and the invite links (a member makes one, the maker takes it back, its holder reads it and joins by it).
 */
export const roomsPrivateContract = {
  createPrivate: roomsPost('/v1/rooms/private/create', CreatePrivateRoomSchema, PrivateRoomCreationSchema),
  rename: roomsPost('/v1/rooms/private/rename', RenameRoomSchema, RoomRenameAcceptanceSchema),
  setLook: roomsPost('/v1/rooms/private/look', SetRoomLookSchema, RoomLookAcceptanceSchema),
  setInvitesOpen: roomsPost('/v1/rooms/private/invites-open', SetInvitesOpenSchema, RoomInvitesOpenAcceptanceSchema),
  removeMember: roomsPost(
    '/v1/rooms/private/members/remove',
    RemoveRoomMemberSchema,
    RoomMemberRemovalAcceptanceSchema,
  ),
  deleteRoom: roomsPost('/v1/rooms/private/delete', DeleteRoomSchema, RoomDeletionAcceptanceSchema),
  createLink: roomsPost('/v1/rooms/private/links/create', CreateRoomLinkSchema, CreateRoomLinkResultSchema),
  revokeLink: roomsPost('/v1/rooms/private/links/revoke', RevokeRoomLinkSchema, RoomLinkRevocationSchema),
  resolveLink: roomsPost('/v1/rooms/links/resolve', ResolveRoomLinkSchema, RoomLinkPreviewSchema),
  joinByLink: roomsPost('/v1/rooms/links/join', JoinRoomByLinkSchema, JoinRoomByLinkResultSchema),
};

/** Discussions, their messages and the labelled AI inhabitants. */
export const roomsDiscussionContract = {
  createDiscussion: roomsPost('/v1/rooms/discussions/create', CreateDiscussionSchema, DiscussionCreationSchema),
  readDiscussion: roomsPost('/v1/rooms/discussions/read', ReadDiscussionSchema, DiscussionViewSchema),
  markRead: roomsPost('/v1/rooms/discussions/mark-read', MarkRoomReadSchema, RoomReadMarkSchema),
  history: roomsPost('/v1/rooms/discussions/history', ReadDiscussionHistorySchema, DiscussionHistoryPageSchema),
  changes: roomsPost('/v1/rooms/discussions/changes', ReadDiscussionChangesSchema, DiscussionChangesPageSchema),
  send: roomsPost('/v1/rooms/discussions/send', SendRoomMessageSchema, RoomMessageAcceptanceSchema),
  openSnippet: roomsPost('/v1/rooms/discussions/snippets/open', OpenRoomSnippetSchema, RoomSnippetOpeningSchema),
  pin: roomsPost('/v1/rooms/discussions/pin', PinDiscussionSchema, DiscussionPinAcceptanceSchema),
  hideMessage: roomsPost('/v1/rooms/discussions/hide', HideRoomMessageSchema, RoomMessageHidingAcceptanceSchema),
  markUseful: roomsPost('/v1/rooms/discussions/useful', MarkUsefulSchema, UsefulAcceptanceSchema),
  react: roomsPost('/v1/rooms/discussions/react', ReactToRoomMessageSchema, RoomReactionAcceptanceSchema),
  askInhabitant: roomsPost('/v1/rooms/inhabitants/ask', AskInhabitantSchema, InhabitantAskAcceptanceSchema),
  /** A member asks for a Reel of the library Scroll a message shows (v6 5.7). */
  requestReel: roomsPost('/v1/rooms/discussions/reel', RequestRoomReelSchema, RoomReelAcceptanceSchema),
};

/** The room's sky and a debate's vote (v3 R-5). */
export const roomsSkyContract = {
  sky: roomsPost('/v1/rooms/sky/read', ReadRoomSkySchema, RoomSkyViewSchema),
  nameConstellation: roomsPost('/v1/rooms/sky/name', NameConstellationSchema, ConstellationVoteAcceptanceSchema),
  voteDebate: roomsPost('/v1/rooms/debates/vote', VoteDebateSchema, DebateVoteAcceptanceSchema),
};

/** Watch together: read the stage, the Reels a room may watch, start one, join, leave and stop (v3 R-10). */
export const roomsWatchContract = {
  watch: roomsPost('/v1/rooms/watch/read', ReadRoomWatchSchema, RoomWatchSchema),
  watchReels: roomsPost('/v1/rooms/watch/reels', ReadWatchReelsSchema, WatchReelsSchema),
  startWatch: roomsPost('/v1/rooms/watch/start', StartWatchSchema, WatchStartedAcceptanceSchema),
  joinWatch: roomsPost('/v1/rooms/watch/join', JoinWatchSchema, WatchJoinedAcceptanceSchema),
  leaveWatch: roomsPost('/v1/rooms/watch/leave', LeaveWatchSchema, WatchLeftAcceptanceSchema),
  stopWatch: roomsPost('/v1/rooms/watch/stop', StopWatchSchema, WatchStoppedAcceptanceSchema),
};

/** The Feed (residents' finds and people's posts), what the residents remember and votes (v3 R-8, R-8b). */
export const roomsFeedContract = {
  feed: roomsPost('/v1/rooms/feed/read', ReadRoomFeedSchema, RoomFeedSchema),
  postFind: roomsPost('/v1/rooms/feed/post', PostRoomFindSchema, RoomFindPostedAcceptanceSchema),
  votePost: roomsPost('/v1/rooms/feed/vote', VoteRoomPostSchema, RoomPostVoteAcceptanceSchema),
};

/** The quiet room: leave a question for people (v3 R-7). */
export const roomsQuietContract = {
  leaveQuestion: roomsPost('/v1/rooms/questions/leave', LeaveQuestionSchema, QuestionLeftAcceptanceSchema),
  questionNotice: roomsPost('/v1/rooms/questions/notice', SetQuestionNoticeSchema, QuestionNoticeAcceptanceSchema),
};

/**
 * Served by the API's rooms controller, with Social's problem family and cache policy. The parts are
 * named so that the declaration the compiler writes for this object stays bounded.
 */
export const roomsContract: typeof roomsRoomContract &
  typeof roomsPrivateContract &
  typeof roomsDiscussionContract &
  typeof roomsSkyContract &
  typeof roomsWatchContract &
  typeof roomsFeedContract &
  typeof roomsQuietContract = {
  ...roomsRoomContract,
  ...roomsPrivateContract,
  ...roomsDiscussionContract,
  ...roomsSkyContract,
  ...roomsWatchContract,
  ...roomsFeedContract,
  ...roomsQuietContract,
};

/**
 * D-069's allow-list as data: every key of every `roomsContract` answer whose name speaks of a count, a total,
 * presence or activity (a camelCase word of count, total, online, here, active, unread or seen, or a name that starts
 * with lastMessage or lastActivity), and the one view it may appear on. A member's own view of a room carries the
 * `read` entries (`view: 'member'`); the rest are not about people in the room and are named so no one mistakes them
 * for presence. A new key of that kind in any answer
 * fails the contract test until it is added here on purpose, with a reason.
 */
export const ROOM_COUNT_AND_ACTIVITY_FIELDS: readonly {
  readonly route: keyof typeof roomsContract;
  /** The branch of the answer's `status` it sits on, when the answer has one. */
  readonly view: string | undefined;
  readonly path: string;
  readonly why: string;
}[] = [
  { route: 'read', view: 'member', path: 'here', why: 'who has the room open: faces, never an AI' },
  { route: 'read', view: 'member', path: 'here.count', why: 'people here, only from three (D-069)' },
  {
    route: 'read',
    view: 'member',
    path: 'lastMessageAt',
    why: 'when the newest visible message a person wrote was sent: the words of a resident do not count (D-243)',
  },
  { route: 'read', view: 'member', path: 'memberTotal', why: 'current members, for the room menu' },
  {
    route: 'read',
    view: 'member',
    path: 'activeLinks',
    why: 'how many invite links a private room has that work now, for its maker\'s "Stop all links"; no member sees it but the maker, and it names no person',
  },
  { route: 'read', view: 'member', path: 'you.noticeSeenAt', why: 'when the caller read the AI notice: their own' },
  {
    route: 'list',
    view: 'ready',
    path: 'items.unread',
    why: "the reader's own unread and mentions, never anyone else's: how many messages from others came after their read marks (only with All messages, at most 99)",
  },
  {
    route: 'list',
    view: 'ready',
    path: 'items.mentions',
    why: "the reader's own unread and mentions, never anyone else's: how many unread notices of a mention of them the room holds (at most 99)",
  },
  {
    route: 'read',
    view: 'member',
    path: 'general.lastActivityAt',
    why: 'when the discussion last had a message: orders the list',
  },
  {
    route: 'read',
    view: 'member',
    path: 'discussions.lastActivityAt',
    why: 'when the discussion last had a message: orders the list',
  },
  {
    route: 'read',
    view: 'member',
    path: 'general.replyCount',
    why: 'how many messages the discussion shows: a topic card in it reads the topic by this figure',
  },
  {
    route: 'read',
    view: 'member',
    path: 'discussions.replyCount',
    why: 'how many messages the discussion shows: a topic card reads the topic by this figure',
  },
  {
    route: 'read',
    view: 'member',
    path: 'general.lastReplyBy',
    why: 'who spoke last in the discussion, as a name and whether it is an AI: a topic card reads it; left out for a blocked person',
  },
  {
    route: 'read',
    view: 'member',
    path: 'discussions.lastReplyBy',
    why: 'who spoke last in the discussion, as a name and whether it is an AI: a topic card reads it; left out for a blocked person',
  },
  {
    route: 'topics',
    view: 'ready',
    path: 'topics.lastReplyBy',
    why: 'who spoke last in the topic: the forum list; left out for a blocked person',
  },
  {
    route: 'topics',
    view: 'ready',
    path: 'topics.answered',
    why: 'whether anyone but the starter has spoken in the topic: the Unanswered sort and its row',
  },
  {
    route: 'topics',
    view: 'ready',
    path: 'topics.lastActivityAt',
    why: 'when the topic last had a message: orders the list',
  },
  {
    route: 'topics',
    view: 'ready',
    path: 'topics.replyCount',
    why: 'how many messages the topic shows: the forum list',
  },
  {
    route: 'topics',
    view: 'ready',
    path: 'topics.usefulCount',
    why: 'how many marks of Useful its answers have: shown on the topic, never on a message or to an author',
  },
  {
    route: 'channels',
    view: 'ready',
    path: 'channels.lastActivityAt',
    why: 'when the channel last had a message: the Feed row says how long ago it was posted to (v5 screen V5_P02)',
  },
  {
    route: 'channels',
    view: 'ready',
    path: 'channels.replyCount',
    why: 'how many messages the channel shows: the one small line of its row (V5_P02)',
  },
  {
    route: 'channels',
    view: 'ready',
    path: 'channels.lastReplyBy',
    why: 'who spoke or posted last, as a name and whether it is an AI: the row names them (V5_P02); left out for a blocked person',
  },
  {
    route: 'channels',
    view: 'ready',
    path: 'threads.rows.lastActivityAt',
    why: 'when the thread last had a message: the list is in the Hot order, which reads it (V5_P02)',
  },
  {
    route: 'channels',
    view: 'ready',
    path: 'threads.rows.replyCount',
    why: 'how many messages the thread shows: "4 replies" under its name (V5_P02)',
  },
  {
    route: 'channels',
    view: 'ready',
    path: 'threads.rows.lastReplyBy',
    why: 'who spoke last in the thread, as a name and whether it is an AI; left out for a blocked person',
  },
  {
    route: 'channels',
    view: 'ready',
    path: 'threads.total',
    why: 'how many threads the room has, for "All N" (V5_P02, V5_03)',
  },
  {
    route: 'people',
    view: 'ready',
    path: 'here',
    why: 'who has the room open now, by public profile, the reader first and never an AI: "Here now" (V6_D01, V5_P03)',
  },
  {
    route: 'people',
    view: 'ready',
    path: 'notHere',
    why: 'the other current members of a room of at most 20 people, who are not here now: a room that small lists its members (V6_D01, V6_P04)',
  },
  {
    route: 'people',
    view: 'ready',
    path: 'notHere.lastHere',
    why: 'how long ago a member was last here, in a coarse step (hours today, last night, days, weeks, long ago) and never a time: a room of at most 20 people lists its members (V6_D01, V6_P04)',
  },
  {
    route: 'people',
    view: 'ready',
    path: 'memberCount',
    why: 'current members, for the footer line of the people panel: a room of at most 20 people lists its members (V6_D01, V6_P04)',
  },
  {
    route: 'resolveLink',
    view: 'available',
    path: 'memberCount',
    why: 'how many people are inside, for the holder of a valid link ("<A>, <B> and <C> are inside", V6_P11); no activity and no other number',
  },
  {
    route: 'preferences',
    view: undefined,
    path: 'you.noticeSeenAt',
    why: 'the same own mark, in the answer to setting it',
  },
  {
    route: 'readDiscussion',
    view: 'ready',
    path: 'content.sequence.total',
    why: "how many Parts the discussion's series has: a fact about content, not people",
  },
  {
    route: 'reports',
    view: undefined,
    path: 'reports.count',
    why: 'how many different people reported a message, for its moderators only (D-055)',
  },
];
