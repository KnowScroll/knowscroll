import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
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
import { useChatBack } from './list-beside';
import { PersonAvatar } from './person-avatar';
import { useTalkListLook } from './talk-list-look';
import { useFriends } from './use-friends';

/** What is going on with the message, where a screen reader hears it. */
const troubleWords = (state: ChatStartState, name: string): string | undefined => {
  if (state === 'unconfirmed') return 'No connection. Your words are still here, so you can send them again.';
  if (state === 'unavailable') return `You can’t message ${name} right now.`;
  if (state === 'failed') return 'That didn’t work. Your words are still here, so you can send them again.';
  return undefined;
};

/** Writing to a friend before there is a chat. */
function FirstMessage({
  scope,
  friend,
  draft,
  onDraft,
}: {
  readonly scope: AccountScope;
  readonly friend: ShareTarget;
  readonly draft: string;
  readonly onDraft: (text: string) => void;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const theme = useTalkTheme();
  const desktop = useDisplay().breakpoint === 'desktop';
  const { displayName: name } = friend.person;
  const [chat] = useState(() =>
    createChatStart({
      scope,
      friend,
      newId: newCommandId,
      onTalkChanged: () => void client.invalidateQueries({ queryKey: scope.queryKey(TALK_QUERY_KEY) }),
    }),
  );
  const state = useSyncExternalStore(chat.subscribe, chat.getState, chat.getState);
  const trouble = troubleWords(state, name);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  useDocumentTitle(name);
  const send = async (text: string) => {
    const started = await chat.start(text);
    // Somebody who went somewhere else meanwhile stays there: their words go without them.
    if (started === undefined || !here.current) return;
    // In place of this page, so Back goes to Talk and never to an empty chat.
    router.replace(conversationHref(started, { writing: true }));
  };
  return (
    <View style={styles.page}>
      <View style={[underChatHeader, styles.words]}>
        <Text variant="bodyS" color={theme.textQuiet} align="center">
          {friend.conversation === undefined
            ? `Say hello to ${name}. The chat starts with your first message.`
            : `${name} just wrote to you. You’ll see it when you send this.`}
        </Text>
      </View>
      <View accessibilityLiveRegion="polite" style={state === 'idle' ? null : styles.trouble}>
        {state === 'starting' ? (
          <Text variant="notice" color={theme.textQuiet} align="center">
            Sending…
          </Text>
        ) : trouble === undefined ? null : (
          <Text variant="notice" color={theme.danger} align="center">
            {trouble}
          </Text>
        )}
      </View>
      <Composer
        name={name}
        value={draft}
        onChange={onDraft}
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
  const [draft, setDraft] = useState('');
  const now = friends.items.find(({ person }) => person.personId === to);
  const [met, setMet] = useState(now);
  if (now !== undefined && now !== met) setMet(now);
  // Somebody who was here a moment ago is still who the person writes to: what is written never goes by itself.
  const friend = now ?? met;
  // A chat that is there already opens, unless something is being written here: that would be lost.
  const there = friend?.conversation === undefined || draft !== '' ? undefined : conversationHref(friend.conversation);
  useEffect(() => {
    if (there !== undefined) router.replace(there);
  }, [there, router]);
  const home = () => (router.canGoBack() ? router.back() : router.replace('/conversations'));
  const back = useChatBack(0, desktop, home);
  return (
    <View style={styles.page}>
      {friends.status === 'loading' || there !== undefined ? (
        <View style={[underChatHeader, styles.words]}>
          <Skeleton rows={2} label="Loading conversation" />
        </View>
      ) : friend !== undefined ? (
        <FirstMessage key={to} scope={scope} friend={friend} draft={draft} onDraft={setDraft} />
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
        back={back}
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
