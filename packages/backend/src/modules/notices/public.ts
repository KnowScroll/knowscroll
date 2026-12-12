import type { z } from 'zod';
import type { NoticesPageSchema, NoticesReadMarkSchema } from '@knowscroll/contracts';
import type { PersonalAuthority, PersonalScopeTx } from '../identity/public.js';
import type { NewNotice, Result } from './application/ports.js';

export type {
  NewNotice,
  NoticeActorRef,
  NoticeKind,
  NoticeRef,
  NoticeRefusal,
  NoticeSubject,
  ReadNoticeSubjects,
  Result as NoticeResult,
} from './application/ports.js';
/**
 * The rule of who is told about a mention, and the setting a member keeps for a room. Pure: the caller reads the settings
 * and the blocks, this decides.
 */
export { mentionRecipients, type NotifySetting } from './domain/recipients.js';

/**
 * Port: leaves in-app notices for other people inside the transaction of the thing that caused them, and says how many unread
 * mentions a room holds for one person. A notice is never push and never email, and holds no message text.
 */
export interface Notices {
  /**
   * Stores the notices and hints each distinct recipient's inbox once. Called inside the caller's personal scope and after
   * the rows the notices point at are written, so a rollback takes the notices with it. The hint is the recipient's inbox
   * revision on their own universe, after commit, naming no person and no room. The caller has already decided who is told:
   * this checks nothing but stores what it is given. Needs no lock of its own; see the rooms README for where it sits in
   * the lock order.
   */
  record(scope: PersonalScopeTx, notices: readonly NewNotice[], now: Date): Promise<void>;
  /**
   * How many unread mentions each of these rooms holds for the account, at most 99, for the badge of a room row. A mention of a
   * message that is hidden or deleted, of a room the person left or turned Off, or by a person they blocked, is not counted. A room with
   * none is absent from the map.
   */
  unreadMentions(
    scope: PersonalScopeTx,
    accountId: string,
    roomIds: readonly string[],
  ): Promise<ReadonlyMap<string, number>>;
}
export const NOTICES = Symbol('notices.recorder');

/**
 * The person's own notices. Every method takes the caller's claimed authority and an unparsed body, and re-checks authority
 * itself. Reading creates no evidence and tells nobody that a notice was seen.
 */
export interface NoticeUseCases {
  /** The caller's notices, newest first: only those that can still be shown, with the words of the message as they stand now. */
  list(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof NoticesPageSchema>>>;
  /** Marks notices read, by ID or all the mentions of one room, and hints the caller's own inbox when something changed. */
  markRead(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof NoticesReadMarkSchema>>>;
}
export const NOTICE_USE_CASES = Symbol('notices.useCases');

/**
 * Port: of these notices of one account, which may still be shown, with the room's name and, for a mention, the words of the message
 * as they stand now. Defined here and implemented by Rooms, because only Rooms may read a room's messages and members; a composition
 * root binds the two. See `ReadNoticeSubjects`.
 */
export const READ_NOTICE_SUBJECTS = Symbol('notices.readSubjects');
