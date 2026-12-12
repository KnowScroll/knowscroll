import { useGlobalSearchParams, usePathname, useRouter } from 'expo-router';
import { useContext, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import type { RoomListItem } from '@knowscroll/contracts';
import { borderWidth, content, layout, radius, spacing } from '@knowscroll/design-tokens';
import { Icon, Text, useFocusRing } from '@knowscroll/ui';
import { useAccountScope } from '../../providers/account-scope';
import { useReadRoomNotices } from '../notices/use-notices';
import { ChannelList } from './channel-list';
import { RoomEmblem } from './identity/room-emblem';
import { PeoplePanel } from './people-panel';
import { isRoomId, roomHref, type CurrentChannel } from './room-links';
import { RoomMenu } from './room-menu';
import { RoomWorkspaceContext } from './room-workspace-context';
import { useRoomNavigation } from './use-room-navigation';
import { useRoom, useRoomChannels, useRoomList, useRoomMembers } from './use-room';

const LEFT_WIDTH = 304;
const RIGHT_WIDTH = 288;

/**
 * The room the layout holds for everything inside it: the one room controller, the channel list and the people, read once for the
 * screens in the centre and the panes beside them. The list and the people are read only for a member.
 */
export function RoomProvider({
  scope,
  roomId,
  desktop,
  children,
}: {
  readonly scope: AccountScope;
  readonly roomId: string;
  /** The desktop layout is on: a member also gets the panes. */
  readonly desktop: boolean;
  readonly children: ReactNode;
}) {
  const { controller, state } = useRoom(scope, roomId);
  const member = state.view?.status === 'member';
  // Opening any channel of the room reads its mentions: the badge in Talk clears at once.
  useReadRoomNotices(scope, roomId, member);
  const channels = useRoomChannels(scope, roomId, member);
  const members = useRoomMembers(scope, roomId, member);
  const [watchOpen, setWatchOpen] = useState(false);
  const value = {
    controller,
    state,
    panes: desktop && member,
    channels,
    members,
    watchSheet: { open: watchOpen, setOpen: setWatchOpen },
  };
  return <RoomWorkspaceContext.Provider value={value}>{children}</RoomWorkspaceContext.Provider>;
}

/** Gives a screen the room it needs: the layout's if it stands in one, or its own for a screen shown on its own (a test, a preview). */
export function EnsureRoom({
  scope,
  roomId,
  children,
}: {
  readonly scope: AccountScope;
  readonly roomId: string;
  readonly children: ReactNode;
}) {
  const existing = useContext(RoomWorkspaceContext);
  if (existing !== undefined) return <>{children}</>;
  return (
    <RoomProvider scope={scope} roomId={roomId} desktop={false}>
      {children}
    </RoomProvider>
  );
}

/** One of the person's rooms in the desktop's left pane (V6_D01 "Your rooms"): its emblem, its name and what kind of room it is. */
function YourRoom({ item, current }: { readonly item: RoomListItem; readonly current: boolean }) {
  const router = useRouter();
  const focus = useFocusRing('onLight');
  const { identity } = item.room;
  const kind =
    item.room.kind === 'private'
      ? 'private'
      : item.room.joinRule === 'friends_of_members'
        ? 'friends’ room'
        : 'open room';
  return (
    <Pressable
      {...focus.props}
      role="link"
      onPress={() => (current ? undefined : router.navigate(roomHref(item.room.roomId)))}
      aria-current={current ? 'page' : undefined}
      style={[styles.yourRoom, current ? styles.yourRoomOn : null, focus.style]}
      testID={`your-room-${item.room.roomId}`}
    >
      {identity === undefined ? (
        <View style={styles.yourTile} aria-hidden>
          <Icon name="universe" size={18} color={content.ink} />
        </View>
      ) : (
        <RoomEmblem kit={identity.kit} size={32} />
      )}
      <View style={styles.yourText}>
        <Text variant="ui" numberOfLines={1}>
          {item.room.name}
        </Text>
        <Text variant="metaS" color={content.ink2} numberOfLines={1}>
          {kind}
        </Text>
      </View>
    </Pressable>
  );
}

/** The person's own rooms, above the channel list. Only rooms they belong to; an invitation is for Talk. */
function YourRooms({ scope, roomId }: { readonly scope: AccountScope; readonly roomId: string }) {
  const { items } = useRoomList(scope);
  const joined = items.filter((item) => item.standing !== 'invited');
  if (joined.length === 0) return null;
  return (
    <View role="navigation" accessibilityLabel="Your rooms" style={styles.yourRooms} testID="your-rooms">
      <Text variant="monoXs" color={content.ink2} heading={3} style={styles.yourHead}>
        Your rooms
      </Text>
      <View role="list" accessibilityLabel="Your rooms" style={styles.yourList}>
        {joined.map((item) => (
          <View key={item.room.roomId} role="listitem">
            <YourRoom item={item} current={item.room.roomId === roomId} />
          </View>
        ))}
      </View>
    </View>
  );
}

/** Which channel the address says the person is in. */
function useCurrentChannel(): CurrentChannel {
  const pathname = usePathname();
  const { discussionId } = useGlobalSearchParams<{ discussionId?: string }>();
  if (discussionId !== undefined) return { kind: 'discussion', discussionId };
  return pathname.endsWith('/feed') ? { kind: 'feed' } : { kind: 'general' };
}

function Panes({
  scope,
  roomId,
  children,
}: {
  readonly scope: AccountScope;
  readonly roomId: string;
  readonly children: ReactNode;
}) {
  const workspace = useContext(RoomWorkspaceContext)!;
  const view = workspace.state.view;
  const current = useCurrentChannel();
  const navigation = useRoomNavigation(roomId, current);
  const [menu, setMenu] = useState(false);
  if (view?.status !== 'member') return <>{children}</>;
  return (
    <View style={styles.row} testID="room-workspace">
      <ScrollView style={styles.left} contentContainerStyle={styles.leftContent} testID="room-rail">
        <YourRooms scope={scope} roomId={roomId} />
        <ChannelList
          view={view}
          channels={workspace.channels.state}
          current={current}
          onOpen={(row) => navigation.openRow(row)}
          onWatch={() => {
            // A session that is on is on General's stage; with none on, the row offers a Reel there.
            if (workspace.channels.state.view?.watch === undefined) workspace.watchSheet.setOpen(true);
            navigation.openGeneral();
          }}
          onAllThreads={() => navigation.openAllThreads()}
          onRoomMenu={() => setMenu(true)}
        />
      </ScrollView>
      <View style={styles.centre}>{children}</View>
      <ScrollView
        style={styles.right}
        contentContainerStyle={styles.rightContent}
        role="complementary"
        accessibilityLabel="People"
      >
        <PeoplePanel
          members={workspace.members.state}
          identity={view.room.identity}
          addFriendScope={view.room.kind === 'engine' ? scope : undefined}
        />
      </ScrollView>
      <RoomMenu
        scope={scope}
        view={view}
        controller={workspace.controller}
        state={workspace.state}
        members={workspace.members}
        visible={menu}
        onClose={() => setMenu(false)}
      />
    </View>
  );
}

/**
 * A room's layout: it holds the room for the screens inside it. On a desktop (D04, V6_D01) a member sees three panes at once: "Your
 * rooms" over the channel list on the left, the channel in the centre and the people on the right. It is the same list and the same
 * people as the phone's sheets, side by side; the panes read nothing a phone does not, and nothing here is evidence. An outsider sees the
 * preview alone.
 */
export function RoomWorkspace({
  roomId,
  desktop,
  children,
}: {
  readonly roomId: string;
  readonly desktop: boolean;
  readonly children: ReactNode;
}) {
  const { state } = useAccountScope();
  if (!isRoomId(roomId) || state.status !== 'signed_in') return <>{children}</>;
  return (
    <RoomProvider key={roomId} scope={state.scope} roomId={roomId} desktop={desktop}>
      {desktop ? (
        <Panes scope={state.scope} roomId={roomId}>
          {children}
        </Panes>
      ) : (
        children
      )}
    </RoomProvider>
  );
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', backgroundColor: content.paper },
  left: {
    width: LEFT_WIDTH,
    flexGrow: 0,
    flexShrink: 0,
    borderRightWidth: borderWidth.regular,
    borderRightColor: content.ink,
  },
  leftContent: { flexGrow: 1, padding: spacing[3] },
  centre: { flex: 1, minWidth: 0 },
  right: {
    width: RIGHT_WIDTH,
    flexGrow: 0,
    flexShrink: 0,
    borderLeftWidth: borderWidth.regular,
    borderLeftColor: content.ink,
  },
  rightContent: { flexGrow: 1, padding: layout.gutter },
  yourRooms: { gap: spacing[1], paddingBottom: spacing[3] },
  yourHead: { paddingHorizontal: spacing[3] },
  yourList: { gap: spacing['0.5'] },
  yourRoom: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[1],
    borderRadius: radius.md,
  },
  yourRoomOn: { backgroundColor: content.paper2 },
  yourTile: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
    borderColor: content.rule,
  },
  yourText: { flex: 1, minWidth: 0 },
});
