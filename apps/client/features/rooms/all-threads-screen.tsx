import { useRouter } from 'expo-router';
import { useContext } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { content, layout } from '@knowscroll/design-tokens';
import { Skeleton, StateBlock } from '@knowscroll/ui';
import { useDocumentTitle } from '../../platform/document-title';
import { useAccountScope } from '../../providers/account-scope';
import { useTalkListLook } from '../conversations/talk-list-look';
import { useStatusIcons } from '../shell/status-icons';
import { ThreadHeader } from '../threads/thread-chrome';
import { PanelScroll } from './panel-scroll';
import { isRoomId, roomHref } from './room-links';
import { RoomWorkspaceContext } from './room-workspace-context';
import { EnsureRoom } from './room-workspace';
import { TopicsList } from './topics-list';

function AllThreads({
  scope,
  roomId,
}: {
  readonly scope: Parameters<typeof TopicsList>[0]['scope'];
  readonly roomId: string;
}) {
  const router = useRouter();
  const workspace = useContext(RoomWorkspaceContext)!;
  const view = workspace.state.view;
  const back = () => (router.canGoBack() ? router.back() : router.replace(roomHref(roomId)));
  useDocumentTitle(view === undefined ? 'Threads' : `Threads · ${view.room.name}`);
  if (view?.status !== 'member')
    return workspace.state.phase === 'loading' ? (
      <View style={styles.body}>
        <Skeleton rows={4} label="Loading threads" />
      </View>
    ) : (
      <StateBlock
        title="These threads aren’t available"
        body="You may no longer be in this room, or it may have closed."
        actions={[{ label: 'Back to the room', role: 'link', href: roomHref(roomId), onPress: back }]}
      />
    );
  return (
    <>
      <ThreadHeader title="Threads" people={`in ${view.room.name}`} onBack={back} onMenu={undefined} />
      <PanelScroll testID="topics-screen">
        <TopicsList scope={scope} view={view} controller={workspace.controller} state={workspace.state} />
      </PanelScroll>
    </>
  );
}

/**
 * `/rooms/<id>/threads`: every thread of the room, with the Hot, New and Unanswered sorts and the tags (R3 B2), and the ways to
 * start one. The channel list names the first few and says "All N"; the sorts and filters live only here.
 */
export function AllThreadsScreen({ roomId }: { readonly roomId: string }) {
  const { state } = useAccountScope();
  const insets = useSafeAreaInsets();
  useStatusIcons(useTalkListLook().icons);
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
    >
      {!isRoomId(roomId) ? (
        <StateBlock title="These threads aren’t available" body="Check the address and try again." />
      ) : state.status === 'signed_in' ? (
        <EnsureRoom scope={state.scope} roomId={roomId}>
          <AllThreads scope={state.scope} roomId={roomId} />
        </EnsureRoom>
      ) : (
        <StateBlock title="Sign in to see these threads" />
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: content.paper },
  body: { padding: layout.gutter },
});
