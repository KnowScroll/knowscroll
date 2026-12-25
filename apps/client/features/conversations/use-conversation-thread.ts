import { useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  TALK_QUERY_KEY,
  createConversationThread,
  type AccountScope,
  type InboxPage,
  type ThreadController,
  type ThreadState,
} from '@knowscroll/client-core';
import type { DirectConversationRef } from '@knowscroll/contracts';
import { newCommandId } from '../../platform/command-id';
import { useReadingWhileInView } from '../../platform/use-reading-while-in-view';
import { useStandsBack } from '../talk-search/found-message';
import { RESULT_UNREAD } from '../result-unread';

/** How often an open thread asks again, in case a live hint was lost. */
const POLL_MS = 20_000;

/**
 * Reads Talk's list again when this chat is ahead of it, as after the first message of a new one: a live hint does the
 * same, but it can be lost. Once for each new message at most. A list that was never read waits for its own screen.
 */
function useListKeepsUp(scope: AccountScope, conversationId: string, newest: number): void {
  const client = useQueryClient();
  useEffect(() => {
    const key = scope.queryKey(TALK_QUERY_KEY, 'inbox');
    const list = client.getQueryData<InfiniteData<InboxPage>>(key);
    if (list === undefined) return;
    const row = list.pages
      .flatMap(({ items }) => items)
      .find(({ conversation }) => conversation.conversationId === conversationId);
    if ((row?.latestMessageSequence ?? 0) < newest) void client.invalidateQueries({ queryKey: key, exact: true });
  }, [client, scope, conversationId, newest]);
}

/**
 * One open conversation. The controller holds the thread; this hook starts it and keeps it fresh:
 * the first run reads the snapshot, and every later run catches up from the last confirmed
 * position, whether a live inbox hint, a focus or reconnect, the slow poll, or the app returning
 * to the foreground asked for it. While the screen is in view its newest messages count as read, and only then.
 */
export function useConversationThread(
  scope: AccountScope,
  reference: DirectConversationRef,
): { readonly controller: ThreadController; readonly state: ThreadState } {
  const [controller] = useState(() =>
    createConversationThread({ scope, conversation: reference, newId: newCommandId }),
  );
  const state = useSyncExternalStore(controller.subscribe, controller.getState, controller.getState);
  useQuery({
    queryKey: scope.queryKey(TALK_QUERY_KEY, 'thread', reference.conversationId),
    queryFn: async () => {
      await controller.refresh();
      return Date.now();
    },
    notifyOnChangeProps: RESULT_UNREAD,
    staleTime: 0,
    refetchInterval: POLL_MS,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
  useListKeepsUp(scope, reference.conversationId, state.messages.at(-1)?.sequence ?? 0);
  useReadingWhileInView(controller, useStandsBack());
  return { controller, state };
}
