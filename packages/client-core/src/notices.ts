import type { Notice, NoticeKind, RoomListItem, RoomNotify } from '@knowscroll/contracts';
import { TALK_QUERY_KEY } from './account-scope-socket';
import type { AccountScope } from './account-scope';
import { roomListKey } from './room';

const VERSION = 'notices.v1' as const;

/**
 * The person's newest notices, under Talk's key: a hint on their own inbox (the same one Talk listens to), a focus and a
 * reconnect read them again, so a mention that arrives on another device shows here without a poll of its own.
 */
export const noticesKey = (scope: AccountScope): readonly (string | number)[] =>
  scope.queryKey(TALK_QUERY_KEY, 'notices');

/** The newest page of the person's own notices. A failed request throws. */
export async function readNotices(scope: AccountScope, newId: () => string): Promise<readonly Notice[]> {
  const page = await scope.api.notices.read({ version: VERSION, readId: newId() });
  return page.items;
}

/** What a person marks read: one notice (the banner's close) or every mention of a room (they opened it). */
export type NoticeTarget =
  { readonly kind: 'notice'; readonly noticeId: string } | { readonly kind: 'room'; readonly roomId: string };

const unreadMention = (notice: Notice): boolean => notice.kind === 'mention' && notice.readAt === undefined;

/** The kinds of notice the banner shows: a mention, and being matched into a room. Someone joining a room is a badge's business, not a banner's. */
export const BANNER_KINDS: readonly NoticeKind[] = ['mention', 'match_invite'];

/**
 * Marks notices read and clears their badge at once, so a tap never waits on the network. If the server cannot be reached the
 * badge comes back and the lists are read again. A room with nothing unread, as far as the cached lists say, is not asked: only
 * a list not read yet (a link straight into the room) leaves the question to the server. Returns whether it is done.
 */
export async function markNoticesRead(scope: AccountScope, target: NoticeTarget): Promise<boolean> {
  const client = scope.queryClient;
  const noticesAt = noticesKey(scope);
  const roomsAt = roomListKey(scope);
  const notices = client.getQueryData<readonly Notice[]>(noticesAt);
  const rooms = client.getQueryData<readonly RoomListItem[]>(roomsAt);
  // Opening a room reads its mentions and nothing else; a banner's close reads that one notice, whatever its kind.
  const affected = (notices ?? []).filter(
    (notice) =>
      notice.readAt === undefined &&
      (target.kind === 'room'
        ? unreadMention(notice) && notice.room.roomId === target.roomId
        : notice.noticeId === target.noticeId),
  );
  if (target.kind === 'room') {
    const listed = rooms?.find((item) => item.room.roomId === target.roomId);
    if (rooms !== undefined && (listed === undefined || (listed.mentions ?? 0) === 0) && affected.length === 0)
      return true;
  }
  const readAt = new Date().toISOString();
  const touched = new Set(affected.map((notice) => notice.noticeId));
  client.setQueryData<readonly Notice[]>(noticesAt, (old) =>
    old?.map((notice) => (touched.has(notice.noticeId) ? { ...notice, readAt } : notice)),
  );
  client.setQueryData<readonly RoomListItem[]>(roomsAt, (old) =>
    old?.map((item) => {
      if (item.mentions === undefined) return item;
      if (target.kind === 'room') return item.room.roomId === target.roomId ? { ...item, mentions: 0 } : item;
      const gone = affected.filter(
        (notice) => notice.kind === 'mention' && notice.room.roomId === item.room.roomId,
      ).length;
      return gone === 0 ? item : { ...item, mentions: Math.max(0, item.mentions - gone) };
    }),
  );
  try {
    await scope.api.notices.markRead({
      version: VERSION,
      target: target.kind === 'room' ? target : { kind: 'notices', noticeIds: [target.noticeId] },
    });
    return true;
  } catch {
    if (notices !== undefined) client.setQueryData(noticesAt, notices);
    if (rooms !== undefined) client.setQueryData(roomsAt, rooms);
    void client.invalidateQueries({ queryKey: scope.queryKey(TALK_QUERY_KEY) });
    return false;
  }
}

/** Who a notice is about, in a few words: a person by their display name, a resident by the name its room gives it. */
export function noticeActorName(notice: Notice): string {
  if (notice.actor === undefined) return 'Someone';
  return notice.actor.kind === 'person' ? notice.actor.displayName : notice.actor.name;
}

/** What a banner says and where it goes. */
export interface NoticeBannerView {
  /** The small line above: the room and "now" for a mention, "Matched by KnowScroll" for an invitation. */
  readonly label: string;
  /** The main line: who mentioned the person, or the room they were matched into. */
  readonly lead: string;
  /** The first words of the mentioning message, in quotes; none for an invitation, which holds no message and no reason. */
  readonly quote: string | undefined;
  /** `message`: the room, at the message. `talk`: Talk, where the invitation card is; never the room, which is invisible until it opens. */
  readonly opens: 'message' | 'talk';
  /** What the tap does, for a screen reader. */
  readonly action: string;
}

/** The words of one banner. An invitation says the room's name and nothing of why the person was matched. */
export function noticeBannerView(notice: Notice): NoticeBannerView {
  if (notice.kind === 'match_invite')
    return {
      label: 'Matched by KnowScroll',
      lead: `You were matched into ${notice.room.name}`,
      quote: undefined,
      opens: 'talk',
      action: `Open Talk to answer the invitation to ${notice.room.name}`,
    };
  return {
    label: `${notice.room.name} · now`,
    lead: `${noticeActorName(notice)} mentioned you`,
    quote: notice.preview === undefined ? undefined : `“${notice.preview}”`,
    opens: 'message',
    action: `Open ${notice.room.name} at the message`,
  };
}

/** What the banner decides, one notice at a time. */
export interface NoticeBanner {
  /**
   * Takes the newest notices the person has and the room they are in (none: elsewhere in the app). Returns the notice to show now,
   * if any. The first read only learns what was already waiting: a banner is for what arrives while the person is here. `kinds` are
   * the kinds the person's device switches allow (both by default): a kind that is off is never queued.
   */
  readonly observe: (
    items: readonly Notice[],
    openRoomId: string | undefined,
    kinds?: readonly NoticeKind[],
  ) => Notice | undefined;
  /** The person closed this one: it is not shown again. */
  readonly close: (noticeId: string) => void;
}

/**
 * The banner's queue: a mention that arrives, unread, about a room the person is not in, or the invitation to a new room they were
 * matched into. One shows at a time, oldest first, so none is skipped. A notice about the room the person is in is never queued, and one
 * that is read elsewhere, no longer listed, or whose room they enter leaves the queue. A kind the person's device switches turn off is
 * never queued, so turning the switch on later does not bring back what arrived while it was off.
 */
export function createNoticeBanner(): NoticeBanner {
  const known = new Set<string>();
  const closed = new Set<string>();
  let queue: Notice[] = [];
  let started = false;
  return {
    observe(items, openRoomId, kinds = BANNER_KINDS) {
      const bySeen = [...items].reverse();
      if (!started) {
        started = true;
        for (const notice of bySeen) known.add(notice.noticeId);
        return undefined;
      }
      for (const notice of bySeen) {
        if (known.has(notice.noticeId)) continue;
        known.add(notice.noticeId);
        if (notice.readAt === undefined && kinds.includes(notice.kind) && notice.room.roomId !== openRoomId)
          queue.push(notice);
      }
      const current = new Map(items.map((notice) => [notice.noticeId, notice]));
      queue = queue.filter(
        (notice) =>
          kinds.includes(notice.kind) &&
          !closed.has(notice.noticeId) &&
          notice.room.roomId !== openRoomId &&
          // Gone from the list (a hidden message, a room turned Off, a blocked author) or read elsewhere: no banner.
          current.has(notice.noticeId) &&
          current.get(notice.noticeId)?.readAt === undefined,
      );
      return queue[0];
    },
    close(noticeId) {
      closed.add(noticeId);
      queue = queue.filter((notice) => notice.noticeId !== noticeId);
    },
  };
}

/** One choice in a room's Notifications sheet. */
export interface NotifyChoice {
  readonly notify: RoomNotify;
  readonly label: string;
  /** A second line under the label, where the choice needs one. */
  readonly hint?: string;
}

/** The sheet's three choices (V6_P08), in order. */
export const NOTIFY_CHOICES: readonly NotifyChoice[] = [
  { notify: 'all', label: 'All messages' },
  { notify: 'mentions', label: 'Only when someone mentions me', hint: 'People and residents' },
  { notify: 'off', label: 'Off' },
];

const MENU_WORDS: Readonly<Record<RoomNotify, string>> = { all: 'All messages', mentions: 'Mentions', off: 'Off' };

/** The current choice in a word or two, for the room menu's row. */
export const notifyWords = (notify: RoomNotify): string => MENU_WORDS[notify];

/** A count as the row shows it: the list's cap means "that many or more". */
const countText = (count: number, cap: number): string => (count >= cap ? `${String(cap)}+` : String(count));
const CAP = 99;

/** What Talk's room row shows besides the room's name: a mention badge, an unread count, or a muted mark. Each is the reader's own. */
export interface RoomRowView {
  readonly mentions: { readonly text: string; readonly label: string } | undefined;
  readonly unread: { readonly text: string; readonly label: string } | undefined;
  readonly muted: { readonly label: string } | undefined;
}

/** The row's marks for one room. A room the person was only invited to shows none. */
export function roomRowView(item: RoomListItem): RoomRowView {
  if (item.standing === 'invited') return { mentions: undefined, unread: undefined, muted: undefined };
  const mentions = item.mentions ?? 0;
  const unread = item.unread ?? 0;
  return {
    mentions:
      mentions > 0
        ? {
            text: `@ ${countText(mentions, CAP)}`,
            label: `${countText(mentions, CAP)} ${mentions === 1 ? 'mention' : 'mentions'}`,
          }
        : undefined,
    unread:
      unread > 0
        ? {
            text: countText(unread, CAP),
            label: `${countText(unread, CAP)} new ${unread === 1 ? 'message' : 'messages'}`,
          }
        : undefined,
    muted: item.notify === 'off' ? { label: 'notifications off' } : undefined,
  };
}
