import {
  MarkNoticesReadSchema,
  NoticesPageSchema,
  NoticesReadMarkSchema,
  ReadNoticesSchema,
  type Notice,
} from '@knowscroll/contracts';
import type { z } from 'zod';
import type { PersonalAuthority, PersonalScopeTx } from '../../identity/public.js';
import { decodeNoticeCursor, encodeNoticeCursor } from '../domain/cursor.js';
import { previewOf } from '../domain/preview.js';
import {
  ok,
  refuse,
  type NewNotice,
  type NoticePorts,
  type NoticeRow,
  type NoticeSubject,
  type Result,
  type StoredNotice,
} from './ports.js';

/** The most unread mentions a room's badge says; past it the client shows "99+". */
const BADGE_MAX = 99;
/** How many notices one page lists. */
const PAGE_SIZE = 20;
/**
 * How many times one page may fetch more stored notices to fill itself, when some it fetched may no longer be shown (their message
 * was hidden, or the person left). A person whose newest notices are all hidden sees a short page and a cursor, never a long wait.
 */
const FETCH_ROUNDS_MAX = 5;
/**
 * How many of the newest unread mentions of each room the badge looks at, so a busy room never crowds another room's badge out. A
 * room with more unread mentions than this, some of them hidden, may show a smaller badge than the truth; the badge says at most 99.
 */
const UNREAD_LOOKED_AT_PER_ROOM = BADGE_MAX;

const envelope = (scope: PersonalScopeTx) => {
  if (scope.authority.actor.kind !== 'account') throw new Error('NOTICES_ACCOUNT_REQUIRED');
  return {
    version: 'notices.v1' as const,
    scope: { accountId: scope.authority.actor.accountId, privacyEpoch: scope.authority.privacyEpoch },
  };
};

const refOf = (row: StoredNotice) => ({
  noticeId: row.noticeId,
  kind: row.kind,
  roomId: row.roomId,
  discussionId: row.discussionId,
  messageSequence: row.messageSequence,
  actorResident: row.actorResident,
  createdAt: row.createdAt,
});

/**
 * Leaves notices for other people, inside the transaction that caused them, and says how many unread mentions a room holds. The
 * caller has already decided who gets one (`mentionRecipients`): this stores the rows and tells each recipient's inbox once.
 */
export function makeNoticeRecorder(p: NoticePorts) {
  return {
    /**
     * Stores the notices and hints each distinct recipient's inbox once, after commit. It writes nothing when the list is empty, and
     * the hint carries only the recipient's inbox revision, never a person or a room. The rows and the hint commit or roll back
     * with the caller's transaction, so a message that fails leaves no notice behind.
     */
    async record(scope: PersonalScopeTx, notices: readonly NewNotice[], now: Date): Promise<void> {
      if (notices.length === 0) return;
      const rows: readonly NoticeRow[] = notices.map((notice) => ({ ...notice, noticeId: p.newId(), createdAt: now }));
      await p.store.insert(scope, rows);
      await p.tellInboxes(scope, [...new Set(notices.map((notice) => notice.accountId))]);
    },

    /**
     * How many unread mentions of the account each of these rooms holds, at most 99. A mention of a message that is hidden or
     * deleted, of a room the person left or turned Off, or by a person they blocked, is not counted. A room with none is absent.
     */
    async unreadMentions(
      scope: PersonalScopeTx,
      accountId: string,
      roomIds: readonly string[],
    ): Promise<ReadonlyMap<string, number>> {
      if (roomIds.length === 0) return new Map();
      const unread = await p.store.unreadMentions(scope, accountId, roomIds, UNREAD_LOOKED_AT_PER_ROOM);
      if (unread.length === 0) return new Map();
      const shown = await p.readSubjects(scope, accountId, unread);
      const actors = [...new Set(unread.flatMap((row) => (row.actorAccountId === null ? [] : [row.actorAccountId])))];
      const blocked = await p.readBlocked(scope, accountId, actors);
      const byRoom = new Map<string, number>();
      for (const row of unread) {
        if (!shown.has(row.noticeId)) continue;
        if (row.actorAccountId !== null && blocked.has(row.actorAccountId)) continue;
        byRoom.set(row.roomId, Math.min(BADGE_MAX, (byRoom.get(row.roomId) ?? 0) + 1));
      }
      return byRoom;
    },
  };
}

/**
 * The person's own notices: a page of them, and marking them read. Every method takes the caller's claimed authority and an
 * unparsed body, and re-checks authority itself. Reading creates no evidence and tells nobody that a notice was seen.
 */
export function makeNoticeUseCases(p: NoticePorts) {
  /** The notices of one fetch that may be shown, as the client reads them. */
  async function shownFrom(
    scope: PersonalScopeTx,
    accountId: string,
    batch: readonly StoredNotice[],
  ): Promise<ReadonlyMap<string, Notice>> {
    const subjects: ReadonlyMap<string, NoticeSubject> = await p.readSubjects(scope, accountId, batch.map(refOf));
    const actors = [...new Set(batch.flatMap((row) => (row.actorAccountId === null ? [] : [row.actorAccountId])))];
    const blocked = await p.readBlocked(scope, accountId, actors);
    const people = new Map(
      (await p.readPeople(scope, { accountIds: actors })).map((entry) => [entry.accountId, entry.person]),
    );
    const shown = new Map<string, Notice>();
    for (const row of batch) {
      const subject = subjects.get(row.noticeId);
      if (subject === undefined) continue;
      if (row.actorAccountId !== null && blocked.has(row.actorAccountId)) continue;
      // A person with no public profile cannot be named, so a notice about them says nothing and is not listed.
      const person = row.actorAccountId === null ? undefined : people.get(row.actorAccountId);
      if (row.actorAccountId !== null && person === undefined) continue;
      // A resident is named as its room names it now; one that has left the room's cast is not named at all, and the notice says nothing of it.
      const actor =
        person ??
        (row.actorResident === null || subject.residentName === undefined
          ? undefined
          : { kind: 'resident' as const, residentId: row.actorResident, name: subject.residentName });
      const preview = subject.text === undefined ? undefined : previewOf(subject.text);
      shown.set(row.noticeId, {
        noticeId: row.noticeId,
        kind: row.kind,
        room: { roomId: row.roomId, name: subject.roomName },
        ...(row.discussionId === null ? {} : { discussionId: row.discussionId }),
        ...(row.messageSequence === null ? {} : { messageSequence: row.messageSequence }),
        ...(actor === undefined ? {} : { actor }),
        ...(preview === undefined ? {} : { preview }),
        createdAt: row.createdAt.toISOString(),
        ...(row.readAt === null ? {} : { readAt: row.readAt.toISOString() }),
      });
    }
    return shown;
  }

  return {
    /**
     * The caller's notices, newest first, a page at a time. A notice about a message that is hidden or gone, about a room the
     * person left or turned Off, or about a person they blocked, is left out. The words quoted are the message's own as they stand
     * now. The cursor names the last stored notice looked at, shown or not, so a page never repeats and never skips one.
     */
    async list(authority: PersonalAuthority, input: unknown): Promise<Result<z.infer<typeof NoticesPageSchema>>> {
      const parsed = ReadNoticesSchema.safeParse(input);
      if (!parsed.success) return refuse('invalid_input');
      let after = parsed.data.cursor === undefined ? undefined : decodeNoticeCursor(parsed.data.cursor);
      if (parsed.data.cursor !== undefined && after === undefined) return refuse('invalid_input');
      const result = await p.withScope(authority, async (scope): Promise<Result<z.infer<typeof NoticesPageSchema>>> => {
        if (scope.authority.actor.kind !== 'account') return refuse('unavailable');
        const gate = await p.fenceOwn(scope);
        if (gate.kind !== 'active') return refuse('unavailable');
        const items: Notice[] = [];
        let more = false;
        for (let round = 0; round < FETCH_ROUNDS_MAX; round++) {
          // One more than a page is asked for, only to know whether another page exists.
          const batch = await p.store.page(scope, gate.owner.accountId, { after, limit: PAGE_SIZE + 1 });
          const shown = await shownFrom(scope, gate.owner.accountId, batch);
          let consumed = 0;
          for (const row of batch) {
            if (items.length === PAGE_SIZE) break;
            consumed += 1;
            const notice = shown.get(row.noticeId);
            if (notice !== undefined) items.push(notice);
          }
          const last = batch[consumed - 1];
          if (last !== undefined) after = { createdAt: last.createdAt, noticeId: last.noticeId };
          more = consumed < batch.length || batch.length > PAGE_SIZE;
          if (items.length === PAGE_SIZE || !more) break;
        }
        return ok(
          NoticesPageSchema.parse({
            ...envelope(scope),
            readId: parsed.data.readId,
            items,
            ...(more && after !== undefined ? { next: encodeNoticeCursor(after) } : {}),
          }),
        );
      });
      return result.kind === 'entered' ? result.value : refuse('unavailable');
    },

    /**
     * Marks notices read: the ones named, or every unread mention of one room (the person opened it). Only the caller's own are
     * touched, and one that is not theirs, or is already read, changes nothing and is not told apart. When something changed the
     * caller's own inbox is hinted, so their other devices clear the badge. Private bookkeeping: no receipt.
     */
    async markRead(
      authority: PersonalAuthority,
      input: unknown,
    ): Promise<Result<z.infer<typeof NoticesReadMarkSchema>>> {
      const parsed = MarkNoticesReadSchema.safeParse(input);
      if (!parsed.success) return refuse('invalid_input');
      const { target } = parsed.data;
      const result = await p.withScope(
        authority,
        async (scope): Promise<Result<z.infer<typeof NoticesReadMarkSchema>>> => {
          if (scope.authority.actor.kind !== 'account') return refuse('unavailable');
          const gate = await p.fenceOwn(scope);
          if (gate.kind !== 'active') return refuse('unavailable');
          const accountId = gate.owner.accountId;
          const now = p.now();
          const marked =
            target.kind === 'notices'
              ? await p.store.markIds(scope, accountId, target.noticeIds, now)
              : await p.store.markRoom(scope, accountId, target.roomId, now);
          if (marked > 0) await p.tellInboxes(scope, [accountId]);
          return ok(NoticesReadMarkSchema.parse({ ...envelope(scope), marked }));
        },
      );
      return result.kind === 'entered' ? result.value : refuse('unavailable');
    },
  };
}
