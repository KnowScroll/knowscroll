import { z } from 'zod';
import { ConversationScopeSchema } from './conversations.js';
import { UuidSchema } from './ids.js';
import { PublicPersonRefSchema } from './sharing.js';
import { noticesPost } from './social-problems.js';

/**
 * In-app notices: a short line that tells a person something happened that names them (Rooms v6, #962). A notice is
 * never push and never email; it is read inside the app, on the person's own account only. It holds no message text: a
 * mention points at a message, and the read shows its words only while the message is still there to read. A notice about
 * a message that was hidden or deleted is simply not listed.
 */
const Version = z.literal('notices.v1');
const Counter = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

/** The most notices one page lists. */
export const NOTICES_PAGE_MAX = 20;
/** The most notice IDs one mark-read names. */
export const NOTICES_MARK_MAX = 50;
/** How many first characters of a mentioning message a notice may quote. */
export const NOTICE_PREVIEW_MAX_CHARS = 120;

/** `mention` is recorded by rooms; `match_invite` and `member_joined` by the steps that add them. */
export const NoticeKindSchema = z.enum(['mention', 'match_invite', 'member_joined']);
export type NoticeKind = z.infer<typeof NoticeKindSchema>;

/** An opaque position in the list: it grants nothing, and every read rechecks who is asking. */
export const NoticeCursorSchema = z.string().regex(/^kn1_[A-Za-z0-9_-]{8,200}$/);

/** Who a notice is about: a person by their public profile, or a room's resident by its name in that room. */
export const NoticeActorSchema = z.discriminatedUnion('kind', [
  PublicPersonRefSchema,
  /** A room's resident: its ID and the name it has in that room, which is how a person reads who asked them in (v6 5.4). */
  z.strictObject({
    kind: z.literal('resident'),
    residentId: z.string().min(1).max(40),
    name: z.string().min(1).max(24),
  }),
]);
export type NoticeActor = z.infer<typeof NoticeActorSchema>;

export const NoticeSchema = z.strictObject({
  noticeId: UuidSchema,
  kind: NoticeKindSchema,
  /** The room it is about, by its name now. */
  room: z.strictObject({ roomId: UuidSchema, name: z.string().min(1).max(200) }),
  /** Where the mention sits; present for a mention only. */
  discussionId: UuidSchema.optional(),
  messageSequence: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional(),
  actor: NoticeActorSchema.optional(),
  /** The first words of the message, for a mention, while the message can still be read. */
  preview: z.string().min(1).max(NOTICE_PREVIEW_MAX_CHARS).optional(),
  createdAt: z.iso.datetime(),
  /** Absent while the person has not read it. */
  readAt: z.iso.datetime().optional(),
});
export type Notice = z.infer<typeof NoticeSchema>;

/** Reads the caller's own notices, newest first. */
export const ReadNoticesSchema = z.strictObject({
  version: Version,
  readId: UuidSchema,
  cursor: NoticeCursorSchema.optional(),
});
export const NoticesPageSchema = z.strictObject({
  version: Version,
  readId: UuidSchema,
  scope: ConversationScopeSchema,
  items: z.array(NoticeSchema).max(NOTICES_PAGE_MAX),
  /** Where the next page begins; absent on the last one. */
  next: NoticeCursorSchema.optional(),
});
export type NoticesPage = z.infer<typeof NoticesPageSchema>;

/**
 * Marks notices read: the ones named, or every mention of one room (the person opened it). Private bookkeeping with no receipt, so the same
 * call again, or a notice that is not the caller's, changes nothing and is not told apart from one that does.
 */
export const MarkNoticesReadSchema = z.strictObject({
  version: Version,
  target: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('notices'), noticeIds: z.array(UuidSchema).min(1).max(NOTICES_MARK_MAX) }),
    z.strictObject({ kind: z.literal('room'), roomId: UuidSchema }),
  ]),
});
export const NoticesReadMarkSchema = z.strictObject({
  version: Version,
  scope: ConversationScopeSchema,
  /** How many notices this call moved from unread to read. */
  marked: Counter,
});

export const noticesContract = {
  read: noticesPost('/v1/notices/read', ReadNoticesSchema, NoticesPageSchema),
  markRead: noticesPost('/v1/notices/mark-read', MarkNoticesReadSchema, NoticesReadMarkSchema),
};
