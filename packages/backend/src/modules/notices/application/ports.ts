import type { FenceOwnAccount, PersonalScopeTx, WithPersonalScope } from '../../identity/public.js';
import type { ReadBlockedAmong, ReadPublicPeople, TellInboxes } from '../../social/public.js';
import type { NoticePosition } from '../domain/cursor.js';

export type NoticeRefusal = 'invalid_input' | 'unavailable';
export type Result<T> =
  { readonly kind: 'ok'; readonly value: T } | { readonly kind: 'refused'; readonly code: NoticeRefusal };
export const refuse = (code: NoticeRefusal): Result<never> => ({ kind: 'refused', code });
export const ok = <T>(value: T): Result<T> => ({ kind: 'ok', value });

export type NoticeKind = 'mention' | 'match_invite' | 'member_joined';

/** Who a notice is about: a person's account, or a resident of the room by its ID. */
export type NoticeActorRef =
  { readonly kind: 'person'; readonly accountId: string } | { readonly kind: 'resident'; readonly residentId: string };

/** A notice to leave for one person. A mention names the message it sits on; the other kinds name only the room. */
export interface NewNotice {
  readonly accountId: string;
  readonly kind: NoticeKind;
  readonly roomId: string;
  readonly discussionId?: string;
  readonly messageSequence?: number;
  readonly actor?: NoticeActorRef;
}

/** A notice as it is stored. */
export interface NoticeRow extends NewNotice {
  readonly noticeId: string;
  readonly createdAt: Date;
}

/** A notice as it is stored, with what it points at and who it is about but no words. */
export interface StoredNotice {
  readonly noticeId: string;
  readonly kind: NoticeKind;
  readonly roomId: string;
  readonly discussionId: string | null;
  readonly messageSequence: number | null;
  readonly actorAccountId: string | null;
  readonly actorResident: string | null;
  readonly createdAt: Date;
  readonly readAt: Date | null;
}

/**
 * What the owner of the thing a notice points at says about it now: the room's name and, for a mention, the words of the message.
 * Present only while the notice may still be shown (see `ReadNoticeSubjects`).
 */
export interface NoticeSubject {
  readonly roomName: string;
  /** The message's words, for a mention; none for a notice that points at no message. */
  readonly text: string | undefined;
  /** The name the notice's resident has in this room now, when the notice is about a resident that is still in its cast. */
  readonly residentName?: string | undefined;
}

/** What a notice points at, for asking whether it may still be shown. */
export interface NoticeRef {
  readonly noticeId: string;
  readonly kind: NoticeKind;
  readonly roomId: string;
  readonly discussionId: string | null;
  readonly messageSequence: number | null;
  /** The resident the notice is about, by its ID in the room; none for a notice about a person. */
  readonly actorResident: string | null;
  readonly createdAt: Date;
}

/**
 * Port, implemented by Rooms and bound at the composition root: of these notices of one account, the subject of each that may still be
 * shown, by notice ID. Any notice may be shown only while the person is a current member who joined before it and has not turned the
 * room Off (a `match_invite` is for a person who is not yet a member, so it is exempt from the member check only). A mention also needs
 * its message to be shown: the operator did not hide it and it still has words (a deleted account's has none). A notice that may not
 * be shown is absent, so a hidden message drops out of the list and the badge together. Read inside the caller's personal
 * transaction; it decides nothing else.
 */
export type ReadNoticeSubjects = (
  scope: PersonalScopeTx,
  accountId: string,
  refs: readonly NoticeRef[],
) => Promise<ReadonlyMap<string, NoticeSubject>>;

/** One unread mention, for the badge: what it points at and who wrote it. */
export interface UnreadMention extends NoticeRef {
  readonly actorAccountId: string | null;
}

/** The notice rows. Every method runs inside the caller's open personal scope and reads only this module's table. */
export interface NoticeStore {
  insert(scope: PersonalScopeTx, rows: readonly NoticeRow[]): Promise<void>;
  /** The caller's notices, newest first, after `after` when given. */
  page(
    scope: PersonalScopeTx,
    accountId: string,
    query: { readonly after: NoticePosition | undefined; readonly limit: number },
  ): Promise<readonly StoredNotice[]>;
  /** Marks these notices of the account read; how many were unread. */
  markIds(scope: PersonalScopeTx, accountId: string, noticeIds: readonly string[], now: Date): Promise<number>;
  /** Marks the account's unread mentions in this room read; how many were unread. */
  markRoom(scope: PersonalScopeTx, accountId: string, roomId: string, now: Date): Promise<number>;
  /** The newest unread mentions of the account in each of these rooms, at most `limitPerRoom` for each. */
  unreadMentions(
    scope: PersonalScopeTx,
    accountId: string,
    roomIds: readonly string[],
    limitPerRoom: number,
  ): Promise<readonly UnreadMention[]>;
}

export interface NoticePorts {
  readonly withScope: WithPersonalScope;
  readonly fenceOwn: FenceOwnAccount;
  readonly store: NoticeStore;
  readonly readSubjects: ReadNoticeSubjects;
  readonly readPeople: ReadPublicPeople;
  /** Which of these accounts the reader has blocked: a notice about them is left out for the reader. */
  readonly readBlocked: ReadBlockedAmong;
  readonly tellInboxes: TellInboxes;
  newId(): string;
  now(): Date;
}
