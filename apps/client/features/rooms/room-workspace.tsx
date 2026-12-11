import { useGlobalSearchParams, useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import type { AccountScope } from '@knowscroll/client-core';
import type { RoomHere } from '@knowscroll/contracts';
import { borderWidth, content, layout, spacing } from '@knowscroll/design-tokens';
import { useAccountScope } from '../../providers/account-scope';
import { HereNow, HereStrip } from './here-strip';
import { BandTag } from './identity/band-tag';
import { RULE_WORDS } from './room-parts';
import { MemberBody, RoomHeader } from './room-screen';
import { isRoomId } from './room-links';
import { RoomWorkspaceContext } from './room-workspace-context';
import { useRoom } from './use-room';

const LEFT_WIDTH = 304;
const RIGHT_WIDTH = 288;

/** D04's right pane: who is here now. PR 3 rebuilds the desktop layout. */
function RoomExtras({ here }: { readonly here: RoomHere }) {
  return (
    <View style={styles.extras} testID="room-extras">
      <HereNow here={here} />
    </View>
  );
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
  const router = useRouter();
  const { controller, state } = useRoom(scope, roomId);
  const { discussionId } = useGlobalSearchParams<{ discussionId?: string }>();
  const view = state.view;
  const member = view?.status === 'member' ? view : undefined;
  const value = { controller, state, panes: member !== undefined };
  const back = () => (router.canGoBack() ? router.back() : router.replace('/conversations'));
  return (
    <RoomWorkspaceContext.Provider value={value}>
      {member === undefined ? (
        children
      ) : (
        <View style={styles.row} testID="room-workspace">
          <ScrollView style={styles.left} contentContainerStyle={styles.leftContent} testID="room-rail">
            <RoomHeader name={member.room.name} identity={member.room.identity} onBack={back}>
              <View style={styles.tags}>
                <BandTag label={RULE_WORDS[member.room.joinRule]} />
                {member.hasModerator ? <BandTag label="Moderated" /> : null}
                {member.watch?.state === 'live' ? <BandTag label="Reel live" testID="band-live" /> : null}
              </View>
              <HereStrip here={member.here} lastMessageAt={member.lastMessageAt} />
            </RoomHeader>
            <MemberBody
              scope={scope}
              view={member}
              controller={controller}
              state={state}
              rail
              {...(discussionId === undefined ? {} : { selectedDiscussionId: discussionId })}
            />
          </ScrollView>
          <View style={styles.centre}>{children}</View>
          <ScrollView style={styles.right} contentContainerStyle={styles.rightContent}>
            {member === undefined ? null : <RoomExtras here={member.here} />}
          </ScrollView>
        </View>
      )}
    </RoomWorkspaceContext.Provider>
  );
}

/**
 * D04: a room at desktop width. A member sees three panes at once: the room and its threads on the
 * left, the open discussion in the centre, who is here now on the right. An outsider
 * sees the preview alone. It is the same screens as a phone's, side by side: the panes read nothing a
 * phone does not, and nothing here is evidence.
 */
export function RoomWorkspace({ roomId, children }: { readonly roomId: string; readonly children: ReactNode }) {
  const { state } = useAccountScope();
  if (!isRoomId(roomId) || state.status !== 'signed_in') return <>{children}</>;
  return (
    <Panes key={roomId} scope={state.scope} roomId={roomId}>
      {children}
    </Panes>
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
  leftContent: { flexGrow: 1 },
  centre: { flex: 1, minWidth: 0 },
  right: {
    width: RIGHT_WIDTH,
    flexGrow: 0,
    flexShrink: 0,
    borderLeftWidth: borderWidth.regular,
    borderLeftColor: content.ink,
  },
  rightContent: { flexGrow: 1 },
  extras: { gap: spacing[4], padding: layout.gutter },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
});
