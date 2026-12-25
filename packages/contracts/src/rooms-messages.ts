import { z } from 'zod';
import {
  ConversationContentProjectionSchema,
  ConversationContentRefSchema,
  ConversationTextSchema,
} from './conversations.js';
import { UuidSchema } from './ids.js';
import { DrawsEmojiReactions, MAX_REACTION_KINDS, MessageReactionKindSchema } from './message-reactions.js';
import { ResidentColourSchema } from './room-identity.js';
import { RoomSourceSchema } from './room-posts.js';
import { RoomReelCardSchema, RoomReelStateSchema } from './room-reels.js';
import { NewDebateSchema, RoomDebateSchema, RoomMessageStarSchema } from './room-sky.js';
import { PublicPersonRefSchema } from './sharing.js';
import { ResolvedSnippetAnchorSchema, SnippetAnchorSchema, SnippetCardSchema, ThreadEpisodeSchema } from './threads.js';
import {
  Command,
  Counter,
  DiscussionTitle,
  Limit,
  Read,
  Receipt,
  ResidentName,
  Revision,
  ScopedRead,
  continuation,
} from './rooms-wire.js';
import {
  AiAuthorSchema,
  AiContributionKindSchema,
  ResidentIdSchema,
  ResidentRoleSchema,
  RoomAskKindSchema,
  RoomDiscussionKindSchema,
  RoomSpeechTriggerSchema,
  RoomSummarySchema,
  RoomTopicTagSchema,
} from './rooms-kinds-and-summaries.js';

/** Opaque positions in one discussion, like the conversation cursors: they grant nothing and every read rechecks access. */
export const RoomHistoryCursorSchema = z.string().regex(/^krh1_[A-Za-z0-9_-]{22,1024}$/);
export const RoomChangesCursorSchema = z.string().regex(/^krc1_[A-Za-z0-9_-]{22,1024}$/);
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
/** Each kind at most once, in the order of `compareReactionKinds`; a message with none omits the field. */
export const RoomReactionsSchema = z
  .array(RoomReactionSchema)
  .min(1)
  .max(MAX_REACTION_KINDS)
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
  /** The operator hid it. It keeps its place and number. */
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
  ...DrawsEmojiReactions,
  roomId: UuidSchema,
  discussionId: UuidSchema,
  limit: Limit,
});
/** What the person can ask of an inhabitant right now. `resting` is the room's or the person's daily bound, or a room that takes no posts (closed or resting). */
export const RoomInhabitantStatusSchema = z.strictObject({
  residentId: ResidentIdSchema,
  role: ResidentRoleSchema,
  name: ResidentName,
  colour: ResidentColourSchema,
  label: z.string(),
  blurb: z.string().min(1).max(80),
  ask: z.enum(['available', 'preparing', 'resting']),
});
export type RoomInhabitantStatus = z.infer<typeof RoomInhabitantStatusSchema>;
export const DiscussionViewSchema = z.discriminatedUnion('status', [
  z.strictObject({ ...ScopedRead, status: z.literal('unavailable') }),
  z
    .strictObject({
      ...ScopedRead,
      status: z.literal('ready'),
      room: RoomSummarySchema,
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
  ...DrawsEmojiReactions,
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
  ...DrawsEmojiReactions,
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
