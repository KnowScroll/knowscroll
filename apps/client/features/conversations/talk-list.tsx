import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { inboxRowView, threadRowView, type AccountScope } from '@knowscroll/client-core';
import { layout, spacing } from '@knowscroll/design-tokens';
import { Banner, Button, Icon, StateBlock, TalkGroup, TalkListLoading, useTalkTheme } from '@knowscroll/ui';
import { ComingInTalk } from '../access/coming-in-talk';
import { useShows } from '../access/shown';
import { MatchInviteCard } from '../rooms/match-invite-card';
import { RoomRow } from '../rooms/room-row';
import { useMatchInvites } from '../rooms/use-matching';
import { useRoomList } from '../rooms/use-room';
import { InvitationCard } from '../threads/invitation-card';
import { ThreadRow } from '../threads/thread-row';
import { useThreadInbox } from '../threads/use-thread-inbox';
import { PersonRow } from './person-row';
import { useTalkListLook } from './talk-list-look';
import { useTalkInbox } from './use-talk-inbox';

const newestFirst = (first: { readonly at: number }, second: { readonly at: number }) => second.at - first.at;

/**
 * Everything Talk lists for this person: invitations, then threads and people with the newest first, then rooms in the
 * server's own order. `state` is `failed` or `empty` only when there is nothing at all to show.
 */
export function useTalkLists(scope: AccountScope) {
  const inbox = useTalkInbox(scope);
  const inThreads = useThreadInbox(scope);
  const inRooms = useRoomList(scope);
  const matched = useMatchInvites(scope).items;
  const invitations = inThreads.items.filter((item) => item.state === 'invited');
  const threads = inThreads.items
    .filter((item) => item.state !== 'invited')
    .map((item) => ({ item, at: threadRowView(item).at.getTime() }))
    .sort(newestFirst);
  const people = inbox.items.map((item) => ({ item, at: inboxRowView(item).at?.getTime() ?? 0 })).sort(newestFirst);
  const rooms = inRooms.items;
  const nothing = [invitations, matched, threads, people, rooms].every((items) => items.length === 0);
  const failed = inbox.failed || inThreads.failed || inRooms.failed;
  const loading = inbox.loading || inThreads.loading || (nothing && inRooms.loading);
  return {
    state: loading
      ? ('loading' as const)
      : !nothing
        ? ('ready' as const)
        : failed
          ? ('failed' as const)
          : ('empty' as const),
    /** Some of it may be out of date, or missing. */
    failed,
    invitations,
    matched,
    threads: threads.map(({ item }) => item),
    people: people.map(({ item }) => item),
    rooms,
    older: inbox,
    again: () => {
      inbox.retry();
      inThreads.retry();
      inRooms.retry();
    },
  };
}

export type TalkLists = ReturnType<typeof useTalkLists>;

/** Talk's list: invitations as cards, and under them a group of rows for each kind that has any (D-506). */
export function TalkList({
  scope,
  lists,
  currentId,
  level = 2,
  empty,
}: {
  readonly scope: AccountScope;
  readonly lists: TalkLists;
  /** The conversation or thread that is open beside the list. */
  readonly currentId?: string | undefined;
  /** The level of the groups' headings. */
  readonly level?: 2 | 3;
  /** What stands here when there is nothing to list. */
  readonly empty: ReactNode;
}) {
  const look = useTalkListLook();
  const { danger } = useTalkTheme();
  const shows = useShows();
  if (lists.state === 'loading')
    return (
      <TalkListLoading
        label="Loading your chats"
        level={level}
        groups={[
          ...(shows('read:threads') ? [{ label: 'Threads', rows: 2 }] : []),
          { label: 'People', rows: 3 },
          ...(shows('read:rooms') ? [{ label: 'Rooms', rows: 2 }] : []),
        ]}
      />
    );
  if (lists.state === 'failed')
    return (
      <View style={styles.failed}>
        <StateBlock
          tone={look.tone}
          illustration={<Icon name="wifiOff" size={40} color={danger} />}
          title="Talk didn’t load"
          body="Check your connection, then try again. Your chats are safe."
          actions={[{ label: 'Try again', icon: 'retry', onPress: lists.again }]}
        />
      </View>
    );
  if (lists.state === 'empty')
    return (
      <>
        {empty}
        <ComingInTalk />
      </>
    );
  return (
    <View style={styles.list}>
      {lists.failed ? (
        <View style={styles.banner}>
          <Banner
            kind="offline"
            lead="Offline."
            message="This list may be out of date."
            action={{ label: 'Try again', onPress: lists.again }}
          />
        </View>
      ) : null}
      {lists.invitations.map((item) => (
        <InvitationCard key={item.thread.threadId} scope={scope} item={item} level={level} />
      ))}
      {lists.matched.map((invite) => (
        <MatchInviteCard key={invite.inviteId} scope={scope} invite={invite} level={level} />
      ))}
      <TalkGroup
        label="Threads"
        level={level}
        rows={lists.threads.map((item) => ({
          key: item.thread.threadId,
          row: <ThreadRow item={item} current={item.thread.threadId === currentId} />,
        }))}
      />
      <TalkGroup
        label="People"
        level={level}
        rows={lists.people.map((item) => ({
          key: item.conversation.conversationId,
          row: <PersonRow item={item} current={item.conversation.conversationId === currentId} />,
        }))}
      />
      {lists.older.hasMore ? (
        <View style={styles.more}>
          <Button
            label="Show older conversations"
            surface={look.dark ? 'dark' : 'light'}
            busy={lists.older.loadingMore}
            busyLabel="Loading"
            onPress={lists.older.loadMore}
          />
        </View>
      ) : null}
      <TalkGroup
        label="Rooms"
        level={level}
        rows={lists.rooms.map((item) => ({ key: item.room.roomId, row: <RoomRow item={item} /> }))}
      />
      <ComingInTalk />
    </View>
  );
}

const styles = StyleSheet.create({
  /** On wide screens rows keep the reading measure. */
  list: { width: '100%', maxWidth: layout.measureDesktop },
  failed: { paddingTop: spacing[24] },
  banner: { marginTop: spacing[3], marginBottom: spacing[3] },
  more: { paddingTop: spacing[4], alignItems: 'flex-start' },
});
