import { waitingCount, type AccountScope } from '@knowscroll/client-core';
import type { PublicPersonRef, ThreadSummary } from '@knowscroll/contracts';
import { useRoomList } from '../rooms/use-room';
import { useThreadInbox } from '../threads/use-thread-inbox';
import { useTalkInbox } from './use-talk-inbox';

/** What an open chat needs of Talk's list, from the same reads the list makes. */
export function useRestOfTalk(
  scope: AccountScope,
  open: string,
): {
  /** How many other chats have something new. */
  readonly waiting: number;
  /** Who the open chat is with, before the chat itself has been read. */
  readonly peer: PublicPersonRef | undefined;
  readonly threads: readonly ThreadSummary[];
} {
  const chats = useTalkInbox(scope).items;
  const threads = useThreadInbox(scope).items;
  const rooms = useRoomList(scope).items;
  return {
    waiting: waitingCount({ chats, threads, rooms, open }),
    peer: chats.find((item) => item.conversation.conversationId === open)?.peer,
    threads,
  };
}
