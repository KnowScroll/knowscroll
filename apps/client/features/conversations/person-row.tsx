import { useRouter } from 'expo-router';
import { useRef } from 'react';
import { View, type HostInstance } from 'react-native';
import { inboxRowView, listTime } from '@knowscroll/client-core';
import type { DirectConversationSummary } from '@knowscroll/contracts';
import { TalkRow } from '@knowscroll/ui';
import { chatOpens } from './chat-opening';
import { conversationHref } from './conversation-links';
import { PersonAvatar } from './person-avatar';

/** How wide a face, a thread's worlds or a room's emblem is in Talk's list. */
export const ROW_FACE = 46;

/** The name of a row, from everything it has to say. */
export const rowName = (...parts: readonly (string | false | undefined)[]): string =>
  parts.filter((part) => part !== false && part !== undefined && part !== '').join(', ');

/** A chat with a friend in Talk's list: their face, the last words and when. Listing it records nothing about anyone. */
export function PersonRow({ item, current }: { readonly item: DirectConversationSummary; readonly current: boolean }) {
  const router = useRouter();
  const face = useRef<HostInstance>(null);
  const view = inboxRowView(item);
  const href = conversationHref(item.conversation);
  const name = item.peer.displayName;
  const line = [view.preview, item.ended === true ? `${name} left` : ''].filter((words) => words !== '').join(' · ');
  const time = view.at === undefined ? undefined : listTime(view.at, new Date());
  return (
    <TalkRow
      label={rowName(name, view.unread && 'unread', item.own.muted && 'muted', line, time)}
      href={href}
      onPress={() => {
        chatOpens(item.conversation.conversationId, face.current);
        router.push(href);
      }}
      leading={
        <View ref={face} collapsable={false}>
          <PersonAvatar person={item.peer} size={ROW_FACE} />
        </View>
      }
      name={name}
      line={line}
      time={time}
      unread={view.unread}
      muted={item.own.muted}
      current={current}
      testID={`talk-row-${item.conversation.conversationId}`}
    />
  );
}
