import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  TALK_QUERY_KEY,
  createChatStart,
  type AccountScope,
  type ChatStartState,
  type ShareTarget,
} from '@knowscroll/client-core';
import { spacing } from '@knowscroll/design-tokens';
import { Skeleton, StateBlock, Text, useDisplay, useTalkTheme } from '@knowscroll/ui';
import { newCommandId } from '../../platform/command-id';
import { useDocumentTitle } from '../../platform/document-title';
import { ChatHeader } from './chat-header';
import { ChatPage, underChatHeader } from './chat-page';
import { Composer } from './composer';
import { conversationHref } from './conversation-links';
import { PersonAvatar } from './person-avatar';
import { useTalkListLook } from './talk-list-look';
import { useFriends } from './use-friends';

const troubleWords = (state: ChatStartState, name: string): string | undefined => {
  if (state === 'unconfirmed') return 'No connection. Your words are still here, so you can send them again.';
  if (state === 'unavailable') return `You can’t message ${name} right now.`;
  if (state === 'failed') return 'That didn’t work. Your words are still here, so you can send them again.';
  return undefined;
};

/** Writing to a friend before there is a chat. */
function FirstMessage({ scope, friend }: { readonly scope: AccountScope; readonly friend: ShareTarget }) {
  const router = useRouter();
  const client = useQueryClient();
  const theme = useTalkTheme();
  const desktop = useDisplay().breakpoint === 'desktop';
  const { displayName: name } = friend.person;
  const [chat] = useState(() => createChatStart({ scope, friend, newId: newCommandId }));
  const state = useSyncExternalStore(chat.subscribe, chat.getState, chat.getState);
  const [draft, setDraft] = useState('');
  const trouble = troubleWords(state, name);
  useDocumentTitle(name);
  const send = async (text: string) => {
    const started = await chat.start(text);
    if (started === undefined) return;
    void client.invalidateQueries({ queryKey: scope.queryKey(TALK_QUERY_KEY) });
    // In place of this page, so Back goes to Talk and never to an empty chat.
    router.replace(conversationHref(started, { writing: true }));
  };
  return (
    <View style={styles.page}>
      <View style={[underChatHeader, styles.words]}>
        <Text variant="bodyS" color={theme.textQuiet} align="center">
          {`Say hello to ${name}. The chat starts with your first message.`}
        </Text>
      </View>
      <View accessibilityLiveRegion="polite" style={trouble === undefined ? null : styles.trouble}>
        {trouble === undefined ? null : (
          <Text variant="notice" color={theme.danger} align="center">
            {trouble}
          </Text>
        )}
      </View>
      <Composer
        name={name}
        value={draft}
        onChange={setDraft}
        onSend={(text) => void send(text)}
        focusSignal={desktop ? 1 : undefined}
      />
    </View>
  );
}

/** Finds the friend the address names: a reload has only that. */
export function NewChat({ scope, to }: { readonly scope: AccountScope; readonly to: string }) {
  const router = useRouter();
  const { tone } = useTalkListLook();
  const desktop = useDisplay().breakpoint === 'desktop';
  const friends = useFriends(scope);
  const friend = friends.items.find(({ person }) => person.personId === to);
  const there = friend?.conversation === undefined ? undefined : conversationHref(friend.conversation);
  useEffect(() => {
    if (there !== undefined) router.replace(there);
  }, [there, router]);
  const home = () => router.replace('/conversations');
  return (
    <View style={styles.page}>
      {friends.status === 'loading' || there !== undefined ? (
        <View style={[underChatHeader, styles.words]}>
          <Skeleton rows={2} label="Loading conversation" />
        </View>
      ) : friend !== undefined ? (
        <FirstMessage key={to} scope={scope} friend={friend} />
      ) : (
        <View style={underChatHeader}>
          {friends.status === 'failed' ? (
            <StateBlock
              tone={tone}
              title="Can’t load this right now"
              body="Check your connection, then try again."
              actions={[{ label: 'Try again', onPress: friends.again }]}
            />
          ) : (
            <StateBlock
              tone={tone}
              title="You can’t start this chat"
              body="You can message people who are your friends here."
              actions={[{ label: 'Back to Talk', role: 'link', href: '/conversations', onPress: home }]}
            />
          )}
        </View>
      )}
      <ChatHeader
        back={desktop ? undefined : { waiting: 0, onPress: home }}
        face={friend === undefined ? undefined : (size) => <PersonAvatar person={friend.person} size={size} />}
        name={friend?.person.displayName ?? 'New chat'}
      />
    </View>
  );
}

/** `/conversations/new?to=<person>`: a chat with a friend that begins with the next message (D-506). */
export function NewChatScreen({ to }: { readonly to: string }) {
  return <ChatPage reason="message a friend">{(scope) => <NewChat scope={scope} to={to} />}</ChatPage>;
}

const styles = StyleSheet.create({
  page: { flex: 1, minHeight: 0 },
  words: { paddingHorizontal: spacing[6], justifyContent: 'center' },
  trouble: { paddingHorizontal: spacing[6], paddingBottom: spacing[2] },
});
