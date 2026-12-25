import { useRouter } from 'expo-router';
import { useRef } from 'react';
import { View, type HostInstance } from 'react-native';
import { listTime, markWords, peopleOfThread, threadRowView } from '@knowscroll/client-core';
import type { ThreadSummary } from '@knowscroll/contracts';
import { TalkRow, useDisplay } from '@knowscroll/ui';
import { chatOpens } from '../conversations/chat-opening';
import { rowName } from '../conversations/person-row';
import { threadHref } from './thread-links';
import { WorldStrip } from './world-strip';

/**
 * A thread in Talk's list: the worlds of what it is about, who said what last, and when. Which part it began on is in
 * the row's name; the list doesn't know how far anyone is. Listing it records nothing about anyone. Among what a search found
 * (`found` is what was searched for) it says who is in it, and has no marks.
 */
export function ThreadRow({
  item,
  current = false,
  found,
}: {
  readonly item: ThreadSummary;
  readonly current?: boolean;
  readonly found?: string | undefined;
}) {
  const router = useRouter();
  const desktop = useDisplay().breakpoint === 'desktop';
  const worlds = useRef<HostInstance>(null);
  const view = threadRowView(item);
  const href = threadHref(item.thread);
  const { series, people } = item;
  const searched = found !== undefined;
  const unread = view.unread && !searched;
  const muted = item.own.muted && !searched;
  const time = searched ? undefined : listTime(view.at, new Date());
  // Talk's column has no room for the names.
  const line = !searched
    ? view.subtitle
    : `Thread · ${desktop ? `${String(people.length)} ${people.length === 1 ? 'person' : 'people'}` : peopleOfThread(item)}`;
  return (
    <TalkRow
      label={rowName(
        `Thread ${view.title}`,
        series !== undefined && `part ${String(series.part)} of ${String(series.total)}`,
        unread && 'unread',
        muted && 'muted',
        line,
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
      found={searched ? markWords(view.title, found) : undefined}
      line={line}
      time={time}
      unread={unread}
      muted={muted}
      current={current}
      testID={`talk-thread-${item.thread.threadId}`}
    />
  );
}
