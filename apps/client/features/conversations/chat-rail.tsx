import { ScrollView, StyleSheet, View } from 'react-native';
import { useState } from 'react';
import { borderWidth, radius, spacing, universe } from '@knowscroll/design-tokens';
import { CardButton, printedSurface, Text, useTalkTheme } from '@knowscroll/ui';
import { CardLabel, SharedList, WaysOut, type Asking, type ChatActions } from './name-card-parts';
import { PersonAvatar } from './person-avatar';

/** The width of the panel beside an open conversation on a desktop. */
export const CHAT_RAIL_WIDTH = 388;

/**
 * "In this chat": the card behind the friend's name, lying flat beside the chat where a desktop has room for it (D-505).
 * It holds the same things, with one box for starting a thread.
 */
export function ChatRail(chat: ChatActions) {
  const { peer, muted, accountDeleted, onUniverse, onStartThread, onSearch, onMute } = chat;
  const theme = useTalkTheme();
  const [asking, setAsking] = useState<Asking>();
  return (
    <View
      role="complementary"
      aria-label="In this chat"
      style={[styles.rail, { backgroundColor: theme.panel }]}
      testID="chat-rail"
      {...printedSurface()}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.top}>
          <CardLabel>In this chat</CardLabel>
          <View style={styles.person}>
            <PersonAvatar person={peer} size={48} />
            <View style={styles.grows}>
              <Text variant="ui" heading={2} color={universe.ink}>
                {peer.displayName}
              </Text>
              {accountDeleted ? null : (
                <Text variant="meta" color={universe.ink2}>
                  {`@${peer.handle}`}
                </Text>
              )}
            </View>
          </View>
          <View style={styles.actions}>
            {onUniverse === undefined ? null : (
              <CardButton
                icon="universe"
                label="Universe"
                accessibilityLabel={`Visit ${peer.displayName}’s universe`}
                onPress={onUniverse}
                testID="chat-rail-visit"
              />
            )}
            <CardButton icon="search" label="Search" accessibilityLabel="Search this chat" onPress={onSearch} />
            <CardButton
              icon={muted ? 'bell' : 'bellOff'}
              label={muted ? 'Unmute' : 'Mute'}
              accessibilityLabel={muted ? 'Unmute notifications' : 'Mute notifications'}
              onPress={() => onMute(!muted)}
            />
          </View>
          <SharedList shared={chat.shared} complete={chat.complete} go={(open) => open()} />
          {onStartThread === undefined ? null : (
            <View style={styles.promo} testID="chat-rail-thread">
              <Text variant="ui" color={universe.ink}>
                Reading a series together?
              </Text>
              <Text variant="notice" color={universe.ink2}>
                Start a thread: everyone keeps their own place, and you see who is on which part.
              </Text>
              <CardButton
                kind="main"
                icon="branch"
                label="Start a thread"
                onPress={onStartThread}
                testID="chat-rail-start-thread"
              />
            </View>
          )}
        </View>
        <WaysOut {...chat} asking={asking} onAsk={setAsking} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  rail: { width: CHAT_RAIL_WIDTH },
  content: { flexGrow: 1, justifyContent: 'space-between', gap: spacing[5], padding: spacing[6] },
  top: { gap: spacing[4] },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3.5'],
    paddingBottom: spacing[3],
    borderBottomWidth: borderWidth.hairline,
    borderBottomColor: 'rgba(21,48,42,0.12)',
  },
  grows: { flex: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  promo: {
    alignItems: 'flex-start',
    gap: spacing[2],
    padding: 18,
    borderRadius: radius.panel,
    backgroundColor: universe.paper2,
  },
});
