import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AccountScope } from '@knowscroll/client-core';
import { layout, spacing } from '@knowscroll/design-tokens';
import { StateBlock, useDisplay } from '@knowscroll/ui';
import { useAccountScope } from '../../providers/account-scope';
import { TalkFrame } from '../shell/talk-frame';
import { CHAT_HEADER_ROOM, ChatHeader } from './chat-header';
import { ChatOpening } from './chat-opening';
import { TalkInboxPane } from './talk-inbox-pane';
import { useTalkListLook } from './talk-list-look';

/** A page that has a chat's header over it and no messages to scroll under it. */
export const underChatHeader = {
  flex: 1,
  paddingTop: CHAT_HEADER_ROOM + spacing[6],
  paddingHorizontal: layout.gutter,
} as const;

/**
 * The page of one direct chat, whether it is there already or begins with the next message: Talk's frame, the list
 * beside it from 1024 px (D03), and what a person without an account sees.
 */
export function ChatPage({
  currentId,
  reason,
  children,
}: {
  /** The row of Talk's list that this is. */
  readonly currentId?: string | undefined;
  /** What an account is needed for: "Sign in to …". */
  readonly reason: string;
  readonly children: (scope: AccountScope) => ReactNode;
}) {
  const { state, manager } = useAccountScope();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { tone } = useTalkListLook();
  const withInbox = useDisplay().breakpoint === 'desktop' && state.status === 'signed_in';
  // The inbox is a sibling before a chat wrapper that is always there, so a resize across 1024 px adds or removes only
  // the inbox: the open chat keeps its controller, its reads, its socket and any message still being sent.
  return (
    <TalkFrame>
      <View style={styles.panes}>
        {withInbox ? <TalkInboxPane scope={state.scope} currentId={currentId} /> : null}
        <View style={withInbox ? styles.chat : styles.fill}>
          <ChatOpening chatId={currentId ?? ''}>
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : undefined}
              style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}
            >
              {state.status === 'signed_in' ? (
                children(state.scope)
              ) : (
                <View style={underChatHeader}>
                  <ChatHeader
                    back={{ waiting: 0, onPress: () => router.replace('/conversations') }}
                    name="Conversation"
                  />
                  {state.status === 'unavailable' ? (
                    <StateBlock
                      tone={tone}
                      title="Can’t reach your account"
                      body={`Reconnect to ${reason}.`}
                      actions={[{ label: 'Reconnect', onPress: () => void manager.refresh() }]}
                    />
                  ) : (
                    <StateBlock
                      tone={tone}
                      title={`Sign in to ${reason}`}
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
                </View>
              )}
            </KeyboardAvoidingView>
          </ChatOpening>
        </View>
      </View>
    </TalkFrame>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  panes: { flex: 1, minHeight: 0, flexDirection: 'row' },
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  chat: { flex: 1, minWidth: 340, minHeight: 0 },
});
