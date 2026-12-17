import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { TALK_QUERY_KEY, findThread, threadRowView, type AccountScope } from '@knowscroll/client-core';
import type { ContentThreadRef } from '@knowscroll/contracts';
import { layout } from '@knowscroll/design-tokens';
import { Skeleton, StateBlock, useDisplay } from '@knowscroll/ui';
import { newCommandId } from '../../platform/command-id';
import { useDocumentTitle } from '../../platform/document-title';
import { ChatHeader, type ChatHeaderProps } from '../conversations/chat-header';
import { ChatPage, underChatHeader } from '../conversations/chat-page';
import { useChatBack } from '../conversations/list-beside';
import { threadHasList } from '../conversations/talk-columns';
import { useTalkListLook } from '../conversations/talk-list-look';
import { useRestOfTalk } from '../conversations/use-rest-of-talk';
import { InvitationView, threadTitle } from './thread-chrome';
import { threadRefFromParams } from './thread-links';
import { ThreadView } from './thread-view';
import { useContentThread } from './use-content-thread';

/** The way back to Talk, with how many other chats wait. None while Talk's list stands beside the thread. */
function useBack(waiting: number): ChatHeaderProps['back'] {
  const router = useRouter();
  const { width } = useDisplay();
  return useChatBack(waiting, threadHasList(width), () =>
    router.canGoBack() ? router.back() : router.replace('/conversations'),
  );
}

function OpenThread({ scope, thread }: { readonly scope: AccountScope; readonly thread: ContentThreadRef }) {
  const router = useRouter();
  const { controller, state } = useContentThread(scope, thread);
  const { tone } = useTalkListLook();
  const rest = useRestOfTalk(scope, thread.threadId);
  const back = useBack(rest.waiting);
  const leaveToTalk = () => router.replace('/conversations');
  // Talk's list knows the thread's name before the thread has been read.
  const row = rest.threads.find((item) => item.thread.threadId === thread.threadId);
  const title = state.phase === 'loading' && row !== undefined ? threadRowView(row).title : threadTitle(state);
  useDocumentTitle(title);

  // Coming back from a full-screen encounter or a reader: the person's own visited markers may have changed.
  const seen = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (seen.current) void controller.load();
      seen.current = true;
    }, [controller]),
  );

  if (state.phase === 'ready')
    return (
      <ThreadView
        scope={scope}
        thread={thread}
        controller={controller}
        state={state}
        title={title}
        back={back}
        onLeft={leaveToTalk}
      />
    );
  return (
    <View style={underChatHeader}>
      <ChatHeader back={back} name={title} />
      {state.phase === 'loading' ? (
        <Skeleton rows={4} label="Loading thread" />
      ) : state.phase === 'invitation' ? (
        <InvitationView
          state={state}
          onJoin={() => void controller.respond('join')}
          onDecline={() => void controller.respond('decline').then((answered) => answered && leaveToTalk())}
        />
      ) : state.phase === 'unavailable' ? (
        <StateBlock
          tone={tone}
          title="This thread isn’t available"
          body="It may have ended, or you may no longer have access."
          actions={[{ label: 'Back to Talk', role: 'link', href: '/conversations', onPress: leaveToTalk }]}
        />
      ) : (
        <StateBlock
          tone={tone}
          title="Can’t open this thread"
          body="Check your connection and try again."
          actions={[{ label: 'Try again', onPress: () => void controller.load() }]}
        />
      )}
    </View>
  );
}

/** The reference to open: carried by the address, or found in the person's own thread list by ID. */
function ResolvedThread({
  scope,
  params,
}: {
  readonly scope: AccountScope;
  readonly params: { readonly threadId: string; readonly m?: string | undefined; readonly r?: string | undefined };
}) {
  const router = useRouter();
  const { tone } = useTalkListLook();
  const carried = threadRefFromParams(params);
  const lookup = useQuery({
    queryKey: scope.queryKey(TALK_QUERY_KEY, 'find-thread', params.threadId),
    enabled: carried === undefined,
    queryFn: async () => (await findThread(scope, newCommandId, params.threadId)) ?? null,
    staleTime: 60_000,
  });
  const thread = carried ?? lookup.data ?? undefined;
  if (thread !== undefined) return <OpenThread key={thread.threadId} scope={scope} thread={thread} />;
  if (lookup.isPending)
    return (
      <View style={styles.body}>
        <Skeleton rows={4} label="Loading thread" />
      </View>
    );
  return (
    <StateBlock
      tone={tone}
      title="This thread isn’t available"
      body="It may have ended, or you may no longer have access."
      actions={[
        {
          label: 'Back to Talk',
          role: 'link',
          href: '/conversations',
          onPress: () => router.replace('/conversations'),
        },
      ]}
    />
  );
}

/**
 * C04: one content thread. Its parts, its people and its messages are on one screen (D-509). The server holds the messages,
 * who is in it and the coarse place each person shares; what is playing here stays on this device.
 */
export function ThreadScreen(params: {
  readonly threadId: string;
  readonly m?: string | undefined;
  readonly r?: string | undefined;
}) {
  return (
    // From 1280 px Talk's list is the first column (D-327); below it the thread keeps the room it had.
    <ChatPage currentId={params.threadId} name="Thread" reason="read this thread" hasList={threadHasList}>
      {(scope) => <ResolvedThread scope={scope} params={params} />}
    </ChatPage>
  );
}

const styles = StyleSheet.create({ body: { padding: layout.gutter } });
