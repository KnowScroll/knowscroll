import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AccountScope } from '@knowscroll/client-core';
import { layout, spacing, type Breakpoint } from '@knowscroll/design-tokens';
import { SideColumn, StateBlock, useDisplay } from '@knowscroll/ui';
import { useAccountScope } from '../../providers/account-scope';
import { useStatusIcons } from '../shell/status-icons';
import { TalkFrame } from '../shell/talk-frame';
import { FoundInChat } from '../talk-search/found-message';
import { CHAT_HEADER_ROOM, ChatHeader } from './chat-header';
import { ChatOpening } from './chat-opening';
import { ListBesideProvider, useListBesideHere } from './list-beside';
import { LIST_COLUMN_WIDTH } from './talk-columns';
import { TalkInboxPane } from './talk-inbox-pane';
import { useTalkListLook } from './talk-list-look';

/** A page that has a chat's header over it and no messages to scroll under it. */
export const underChatHeader = {
  flex: 1,
  paddingTop: CHAT_HEADER_ROOM + spacing[6],
  paddingHorizontal: layout.gutter,
} as const;

/**
 * The page of one chat or thread, whether it is there already or begins with the next message: Talk's frame, the list
 * beside it where there is room (D03) and the person hasn't put it away (#1055), and what a person without an account sees.
 */
export function ChatPage({
  currentId,
  name = 'Conversation',
  reason,
  hasList = (_width, breakpoint) => breakpoint === 'desktop',
  children,
}: {
  /** The row of Talk's list that this is. */
  readonly currentId?: string | undefined;
  /** What stands in the header until the person is signed in. */
  readonly name?: string;
  /** Whether a window this wide has room for Talk's list beside it: from 1024 px, unless the page needs more for itself. */
  readonly hasList?: (width: number, breakpoint: Breakpoint) => boolean;
  /** What an account is needed for: "Sign in to …". */
  readonly reason: string;
  readonly children: (scope: AccountScope) => ReactNode;
}) {
  const { state, manager } = useAccountScope();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { tone, icons } = useTalkListLook();
  useStatusIcons(icons);
  const { width, breakpoint } = useDisplay();
  const withInbox = hasList(width, breakpoint) && state.status === 'signed_in';
  const list = useListBesideHere(withInbox);
  // The inbox is a sibling before a chat wrapper that is always there, so a resize adds or removes only the inbox: the
  // open chat keeps its controller, its reads, its socket, its player and any message still being sent.
  return (
    <ListBesideProvider value={list}>
      <TalkFrame>
        <FoundInChat chatId={currentId ?? ''}>
          <View style={styles.panes}>
            {withInbox ? (
              <SideColumn show={!list.hidden} width={LIST_COLUMN_WIDTH} testID="talk-column">
                <TalkInboxPane scope={state.scope} currentId={currentId} />
              </SideColumn>
            ) : null}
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
                      <ChatHeader back={{ waiting: 0, onPress: () => router.replace('/conversations') }} name={name} />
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
        </FoundInChat>
      </TalkFrame>
    </ListBesideProvider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  panes: { flex: 1, minHeight: 0, flexDirection: 'row' },
  fill: { flex: 1, minWidth: 0, minHeight: 0 },
  chat: { flex: 1, minWidth: 340, minHeight: 0 },
});
