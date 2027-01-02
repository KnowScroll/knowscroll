import { useRouter } from 'expo-router';
import { useContext } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AccountScope } from '@knowscroll/client-core';
import { content, layout } from '@knowscroll/design-tokens';
import { Skeleton, StateBlock } from '@knowscroll/ui';
import { useAccountScope } from '../../providers/account-scope';
import { ChatColumn } from '../conversations/chat-column';
import { useTalkListLook } from '../conversations/talk-list-look';
import { useStatusIcons } from '../shell/status-icons';
import { OpenDiscussion } from './discussion-screen';
import { MemberRoom } from './member-room';
import { isRoomId } from './room-links';
import { EnsureRoom } from './room-workspace';
import { RoomWorkspaceContext } from './room-workspace-context';

/**
 * What `/rooms/<id>/t/<discussionId>` shows once the room is known: a topic the maker pinned is a channel of the room and opens under
 * the room's own header, with the list one tap away; any other discussion is a thread, a page of its own with Back to where it came from.
 */
function DiscussionOrChannel({
  scope,
  roomId,
  discussionId,
}: {
  readonly scope: AccountScope;
  readonly roomId: string;
  readonly discussionId: string;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const workspace = useContext(RoomWorkspaceContext)!;
  const view = workspace.state.view;
  const pinned =
    view?.status === 'member' && view.discussions.some((entry) => entry.discussionId === discussionId && entry.pinned);
  const { icons } = useTalkListLook();
  // A channel has the room's band at the top, which sets them by its own colour.
  useStatusIcons(pinned ? undefined : icons);
  if (view?.status === 'member' && pinned)
    return (
      <MemberRoom
        scope={scope}
        view={view}
        channel={{ kind: 'discussion', discussionId }}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/conversations'))}
      />
    );
  // Until the room is known a pinned topic cannot be told from a thread, and drawing one as the other would flash.
  if (workspace.state.phase === 'loading')
    return (
      <View style={styles.body}>
        <Skeleton rows={4} label="Loading discussion" />
      </View>
    );
  return (
    <ChatColumn style={[styles.thread, { paddingTop: insets.top }]}>
      <OpenDiscussion key={discussionId} scope={scope} roomId={roomId} discussionId={discussionId} />
    </ChatColumn>
  );
}

/**
 * R02: one discussion of a room. The same thread as a friend's (episodes, the encounter, messages,
 * snippets), with room membership instead of invitations. Messages are conversation, never evidence;
 * what is selected, folded or played is this person's own and stays on this device. AI inhabitants are
 * labelled, answer when asked, may join in on their own within limits, and make nothing.
 */
export function RoomDiscussionScreen(params: { readonly roomId: string; readonly discussionId: string }) {
  const { state, manager } = useAccountScope();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.screen, { paddingBottom: insets.bottom }]}
    >
      {!isRoomId(params.roomId) || !isRoomId(params.discussionId) ? (
        <StateBlock title="This discussion isn’t available" body="Check the address and try again." />
      ) : state.status === 'signed_in' ? (
        <EnsureRoom scope={state.scope} roomId={params.roomId}>
          <DiscussionOrChannel scope={state.scope} roomId={params.roomId} discussionId={params.discussionId} />
        </EnsureRoom>
      ) : state.status === 'unavailable' ? (
        <StateBlock
          title="Can’t reach your account"
          body="Reconnect to read this discussion."
          actions={[{ label: 'Reconnect', onPress: () => void manager.refresh() }]}
        />
      ) : (
        <StateBlock
          title="Sign in to read this discussion"
          actions={[
            {
              label: 'Sign in',
              variant: 'primary',
              role: 'link',
              href: '/welcome',
              onPress: () => router.navigate('/welcome'),
            },
          ]}
        />
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: content.paper },
  thread: { flex: 1 },
  body: { padding: layout.gutter },
});
