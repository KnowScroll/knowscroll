import type { DirectConversationSummary, RoomListItem, ThreadSummary } from '@knowscroll/contracts';
import { inboxRowView } from './talk-format';
import { threadRowView } from './thread-inbox';

/**
 * How many other chats have something new, for the Back button of an open one. A chat, a thread and a room each count
 * once, however much is new in them. What the person muted doesn't count: the server sends no counts for a muted room.
 */
export function waitingCount({
  chats,
  threads,
  rooms,
  open,
}: {
  readonly chats: readonly DirectConversationSummary[];
  readonly threads: readonly ThreadSummary[];
  readonly rooms: readonly RoomListItem[];
  /** The conversation or thread on the screen now. */
  readonly open: string | undefined;
}): number {
  const waiting = [
    ...chats.filter(
      (item) => item.conversation.conversationId !== open && !item.own.muted && inboxRowView(item).unread,
    ),
    ...threads.filter((item) => item.thread.threadId !== open && !item.own.muted && threadRowView(item).unread),
    ...rooms.filter((item) => (item.unread ?? 0) > 0 || (item.mentions ?? 0) > 0),
  ];
  return waiting.length;
}
