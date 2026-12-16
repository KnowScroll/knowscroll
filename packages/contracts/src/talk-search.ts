import { z } from 'zod';
import {
  ConversationContentProjectionSchema,
  ConversationHistoryCursorSchema,
  ConversationScopeSchema,
  DirectConversationRefSchema,
} from './conversations.js';
import { UuidSchema } from './ids.js';
import { PublicPersonRefSchema } from './sharing.js';
import { socialPost } from './social-problems.js';
import { ContentThreadRefSchema, ThreadSummarySchema } from './threads.js';

/** Searching the messages of Talk (D-511): direct chats and threads the caller can open right now. Rooms are not searched. */
const Version = z.literal('talk-search.v1');
const Limit = z.number().int().min(1).max(30);

export const MIN_SEARCH_LETTERS = 2;
export const MAX_SEARCH_LETTERS = 80;
const hidden = /[\p{Cc}\p{Zl}\p{Zp}]/u;

/**
 * What somebody typed. It is part of a POST, so it is never in an address, and the server neither stores nor logs it. Every
 * character is a plain one: nothing in it is a pattern.
 */
export const SearchWordsSchema = z
  .string()
  .max(MAX_SEARCH_LETTERS * 2)
  .refine(
    (words) =>
      words.trim() === words &&
      !hidden.test(words) &&
      [...words].length >= MIN_SEARCH_LETTERS &&
      [...words].length <= MAX_SEARCH_LETTERS,
  );

/** Where the last page ended: the time and the ID of its last message. It grants nothing. */
export const TalkSearchCursorSchema = z.string().regex(/^kts1_[A-Za-z0-9_-]{22,1024}$/);

export const SearchTalkSchema = z.strictObject({
  version: Version,
  readId: UuidSchema,
  words: SearchWordsSchema,
  /** Only in this chat or thread. One the caller can't open has nothing in it. */
  within: UuidSchema.optional(),
  limit: Limit,
  cursor: TalkSearchCursorSchema.optional(),
});

const Place = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('direct'),
    conversation: DirectConversationRefSchema,
    peer: PublicPersonRefSchema,
  }),
  z.strictObject({
    kind: z.literal('thread'),
    thread: ContentThreadRefSchema,
    name: ThreadSummarySchema.shape.name,
    root: ConversationContentProjectionSchema,
  }),
]);
export type TalkSearchPlace = z.infer<typeof Place>;

const Hit = z.strictObject({
  place: Place,
  messageId: UuidSchema,
  sequence: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  author: PublicPersonRefSchema,
  /** The caller wrote it. */
  mine: z.boolean(),
  recordedAt: z.iso.datetime(),
  /** The part of the message that has the words, cut to about two lines. "…" stands where something was left out. */
  excerpt: z.string().min(1).max(400),
  /** A place in the chat's history a little after the message: the page read from it has the message and what is around it. */
  around: ConversationHistoryCursorSchema,
});
export type TalkSearchHit = z.infer<typeof Hit>;

const Scoped = { version: Version, readId: UuidSchema, scope: ConversationScopeSchema };
export const TalkSearchPageSchema = z.discriminatedUnion('status', [
  /** The cursor does not belong to any search. */
  z.strictObject({ ...Scoped, status: z.literal('refresh_required') }),
  /** The database stopped it: more letters make it faster. */
  z.strictObject({ ...Scoped, status: z.literal('too_slow') }),
  z.strictObject({
    ...Scoped,
    status: z.literal('ready'),
    limit: Limit,
    /** Newest first. */
    items: z
      .array(Hit)
      .max(30)
      .refine(
        (items) =>
          new Set(items.map((item) => item.messageId)).size === items.length &&
          items.every((item, n) => n === 0 || Date.parse(items[n - 1]!.recordedAt) >= Date.parse(item.recordedAt)),
      ),
    continuation: z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('more'), cursor: TalkSearchCursorSchema }),
      z.strictObject({ kind: z.literal('end') }),
    ]),
  }),
]);
export type TalkSearchPage = z.infer<typeof TalkSearchPageSchema>;

/** Served by the API's talk search controller. */
export const talkSearchContract = {
  search: socialPost('/v1/social/search', SearchTalkSchema, TalkSearchPageSchema),
};
