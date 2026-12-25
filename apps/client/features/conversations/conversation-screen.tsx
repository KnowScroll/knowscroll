import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { TALK_QUERY_KEY, findConversation, type AccountScope } from '@knowscroll/client-core';
import type { DirectConversationRef } from '@knowscroll/contracts';
import { layout } from '@knowscroll/design-tokens';
import { Skeleton, StateBlock } from '@knowscroll/ui';
import { newCommandId } from '../../platform/command-id';
import { ChatPage } from './chat-page';
import { conversationRefFromParams } from './conversation-links';
import { useTalkListLook } from './talk-list-look';
import { Thread } from './thread-view';
import { useConversationThread } from './use-conversation-thread';

function OpenThread({
  scope,
  reference,
  writing,
}: {
  readonly scope: AccountScope;
  readonly reference: DirectConversationRef;
  readonly writing: boolean;
}) {
  const { controller, state } = useConversationThread(scope, reference);
  return <Thread scope={scope} controller={controller} state={state} reference={reference} writing={writing} />;
}

/** The reference to open: carried by the address, or found in the person's own inbox by ID. */
function ResolvedThread({
  scope,
  params,
}: {
  readonly scope: AccountScope;
  readonly params: {
    readonly conversationId: string;
    readonly m?: string | undefined;
    readonly r?: string | undefined;
    readonly write?: string | undefined;
  };
}) {
  const router = useRouter();
  const { tone } = useTalkListLook();
  const carried = conversationRefFromParams(params);
  const lookup = useQuery({
    queryKey: scope.queryKey(TALK_QUERY_KEY, 'find', params.conversationId),
    enabled: carried === undefined,
    queryFn: async () => (await findConversation(scope, newCommandId, params.conversationId)) ?? null,
    staleTime: 60_000,
  });
  const reference = carried ?? lookup.data ?? undefined;
  if (reference !== undefined)
    return (
      <OpenThread key={reference.conversationId} scope={scope} reference={reference} writing={params.write === '1'} />
    );
  if (lookup.isPending)
    return (
      <View style={styles.body}>
        <Skeleton rows={4} label="Loading conversation" />
      </View>
    );
  return (
    <StateBlock
      tone={tone}
      title="This conversation isn’t available"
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
 * C02: one direct conversation. Messages are read in order from the server, new ones arrive on a
 * live hint (or the next poll, focus or reconnect), and a message being sent stays one bubble
 * until the server's receipt. Opening the thread and reading it records nothing about anyone.
 */
export function ConversationScreen(params: {
  readonly conversationId: string;
  readonly m?: string | undefined;
  readonly r?: string | undefined;
  /** `1` when the person was writing already: the chat began with the message before. */
  readonly write?: string | undefined;
}) {
  return (
    <ChatPage currentId={params.conversationId} reason="read this conversation">
      {(scope) => <ResolvedThread scope={scope} params={params} />}
    </ChatPage>
  );
}

const styles = StyleSheet.create({ body: { padding: layout.gutter } });
