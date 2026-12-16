import { useRouter } from 'expo-router';
import { useRef } from 'react';
import { View, type HostInstance } from 'react-native';
import { listTime, threadRowView } from '@knowscroll/client-core';
import type { ThreadSummary } from '@knowscroll/contracts';
import { TalkRow } from '@knowscroll/ui';
import { chatOpens } from '../conversations/chat-opening';
import { rowName } from '../conversations/person-row';
import { threadHref } from './thread-links';
import { WorldStrip } from './world-strip';

/**
 * A thread in Talk's list: the worlds of what it is about, who said what last, and when. Which part it began on is in
 * the row's name; the list doesn't know how far anyone is. Listing it records nothing about anyone.
 */
export function ThreadRow({ item, current = false }: { readonly item: ThreadSummary; readonly current?: boolean }) {
  const router = useRouter();
  const worlds = useRef<HostInstance>(null);
  const view = threadRowView(item);
  const href = threadHref(item.thread);
  const time = listTime(view.at, new Date());
  const { series } = item;
  return (
    <TalkRow
      label={rowName(
        `Thread ${view.title}`,
        series !== undefined && `part ${String(series.part)} of ${String(series.total)}`,
        view.unread && 'unread',
        item.own.muted && 'muted',
        view.subtitle,
        time,
      )}
      href={href}
      onPress={() => {
        chatOpens(item.thread.threadId, worlds.current);
        router.push(href);
      }}
      leading={
        <View ref={worlds} collapsable={false}>
          <WorldStrip root={item.root} parts={series?.total ?? 1} />
        </View>
      }
      name={view.title}
      line={view.subtitle}
      time={time}
      unread={view.unread}
      muted={item.own.muted}
      current={current}
      testID={`talk-thread-${item.thread.threadId}`}
    />
  );
}
