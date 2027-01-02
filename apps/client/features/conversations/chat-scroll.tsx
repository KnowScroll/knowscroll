import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, type HostInstance } from 'react-native';
import type { OutgoingMessage, QuoteView } from '@knowscroll/client-core';
import { spacing } from '@knowscroll/design-tokens';
import { Button, FootBand, PopIn, Rise, TypingDots, useHeight, useTalkTheme, type RiseHandle } from '@knowscroll/ui';
import { ConnectionPill, OutgoingBubble } from './message-views';
import { useChatSides } from './use-chat-sides';
import type { FollowEnd } from './use-follow-end';

/** React Native Web is silent in between, and somebody can go up in that time: in a browser the chat hears every step. */
const everyMs = Platform.OS === 'web' ? 1 : 100;

/**
 * The scrolling part of a chat: its messages at the foot, the way to the earlier ones at the top, and the note that there
 * is no connection. When something is added at the end or leaves it while the reader is there, the others glide to their
 * new places.
 */
export function ChatScroll({
  end,
  newest,
  older,
  offline,
  under = 0,
  first,
  foot,
  last,
  testID,
  children,
}: {
  readonly end: FollowEnd;
  /** Changes when something is added at the end or leaves it (a message, the dots of a friend who types), and only then. */
  readonly newest: string;
  readonly older: { readonly more: boolean; readonly loading: boolean; readonly load: () => void };
  readonly offline: boolean;
  /** How much of the top is under a see-through header: the messages scroll under it, and start below it. */
  readonly under?: number | undefined;
  /** What stands above the first message and is none: what a room's discussion is about. */
  readonly first?: ReactNode;
  /** What stands over the foot of the messages: the way back to the newest one. */
  readonly foot?: ReactNode;
  /** What stands after every message and is none (D-512). It is told how much of the chat can be seen, in px. */
  readonly last?: ((room: number) => ReactNode) | undefined;
  readonly testID: string;
  readonly children: ReactNode;
}) {
  const theme = useTalkTheme();
  const sides = useChatSides().messages;
  const { ref, onScroll, onContentSizeChange, atEnd } = end;
  const rise = useRef<RiseHandle>(null);
  const before = useRef({ height: 0, newest });
  const messages = useHeight((height) => {
    const last = before.current;
    before.current = { height, newest };
    if (last.height === 0 || height === last.height || newest === last.newest || !atEnd()) return;
    // At the end first, and then drawn where they were: both before the next picture.
    onContentSizeChange();
    rise.current?.makeRoom(height - last.height);
  });
  const [room, setRoom] = useState(Infinity);
  return (
    <View style={styles.frame}>
      <ScrollView
        ref={ref}
        style={styles.frame}
        contentContainerStyle={[styles.content, sides, { paddingTop: Math.max(under, spacing[4]) }]}
        onScroll={onScroll}
        onContentSizeChange={onContentSizeChange}
        onLayout={(event) => {
          end.onLayout(event);
          if (last !== undefined) setRoom(event.nativeEvent.layout.height - under);
        }}
        scrollEventThrottle={everyMs}
        testID={testID}
      >
        {first}
        {older.more ? (
          <Button
            label="Earlier messages"
            size="sm"
            variant="space"
            surface={theme.surface}
            busy={older.loading}
            busyLabel="Loading"
            onPress={older.load}
          />
        ) : null}
        <Rise ref={rise}>
          <View {...messages}>{children}</View>
        </Rise>
        {/* Not among what glides when a message comes: it is the last thing before and after it. */}
        {last === undefined ? null : <Last onHeight={onContentSizeChange}>{last(room)}</Last>}
      </ScrollView>
      <FootBand />
      {foot === undefined ? null : (
        <View pointerEvents="box-none" style={styles.foot}>
          {foot}
        </View>
      )}
      <ConnectionPill show={offline} top={Math.max(under, spacing['2.5'])} />
    </View>
  );
}

/** It can change its own height: the list follows that before the next picture, so its foot never moves. */
function Last({ onHeight, children }: { readonly onHeight: () => void; readonly children: ReactNode }) {
  const height = useHeight(onHeight);
  return <View {...height}>{children}</View>;
}

/** Changes when a message is added at the end (one that arrived, or one just sent), and when a friend's dots come or go. */
export const newestKey = (
  messages: readonly { readonly sequence: number }[],
  outgoing: readonly { readonly commandId: string }[],
  typing = false,
): string => `${String(messages.at(-1)?.sequence ?? 0)}:${String(outgoing.length)}${typing ? ':typing' : ''}`;

/** Opens the chat on this message, the first new one, if what is new does not fit the window. Once, as the chat opens. */
export function useOpenAt(
  end: FollowEnd,
  rowOf: (sequence: number) => HostInstance | undefined,
  sequence: number | undefined,
  /** As on `ChatScroll`: the message stands below the header. */
  under = 0,
) {
  const open = useEffectEvent(() => {
    const row = sequence === undefined ? undefined : rowOf(sequence);
    if (row !== undefined) end.openAt(row, under);
  });
  // A child's effect runs before the one in `useFollowEnd` that goes to the end, so that one already knows to stay.
  useEffect(() => open(), []);
}

/** What the chat held when it opened, so only what comes later pops in. */
export function useArrivals(
  messages: readonly { readonly sequence: number }[],
  outgoing: readonly { readonly commandId: string }[],
) {
  const [opened] = useState(() => ({
    through: messages.at(-1)?.sequence ?? 0,
    outgoing: new Set(outgoing.map(({ commandId }) => commandId)),
  }));
  return {
    /** A message that came after the chat opened. */
    isNew: (sequence: number) => sequence > opened.through,
    /** A message the person sent after the chat opened. */
    isNewlySent: (commandId: string) => !opened.outgoing.has(commandId),
  };
}

/** A friend's new message pops out of its tail. Yours does not: its bubble popped when you sent it. */
export function Arriving({ when, children }: { readonly when: boolean; readonly children: ReactNode }) {
  return when ? <PopIn style={styles.fromTheirTail}>{children}</PopIn> : children;
}

/**
 * The friend is writing: dots at the foot of the chat, where their message will be. They fade when nothing more comes.
 * When the message comes (`newest` changes) they are gone at once, and it pops out of the same place.
 */
export function FriendTypingRow({
  show,
  name,
  newest,
}: {
  readonly show: boolean;
  readonly name: string;
  /** The friend's newest message. */
  readonly newest: number;
}) {
  return (
    // Always there: a screen reader only hears what changes in a place it already knows.
    <View accessibilityLiveRegion="polite" testID="friend-typing">
      <PopIn key={newest} show={show} style={[styles.typing, styles.fromTheirTail]}>
        <TypingDots label={`${name} is typing`} />
      </PopIn>
    </View>
  );
}

/** The messages that are on their way, after everything that arrived. */
export function OutgoingList({
  entries,
  answered,
  isNewlySent,
  onRetry,
  onDismiss,
  onSendWithoutQuote,
}: {
  readonly entries: readonly OutgoingMessage[];
  /** The message a reply answers, as the chat holds it now. */
  readonly answered: (messageId: string) => QuoteView | undefined;
  readonly isNewlySent: (commandId: string) => boolean;
  readonly onRetry: (commandId: string) => void;
  readonly onDismiss: (commandId: string) => void;
  readonly onSendWithoutQuote: (commandId: string) => void;
}) {
  if (entries.length === 0) return null;
  return (
    <View role="list" accessibilityLabel="Messages being sent">
      {entries.map((entry) => (
        <View key={entry.commandId} role="listitem">
          <PopIn arrives={isNewlySent(entry.commandId)} style={styles.fromTheBox}>
            <OutgoingBubble
              entry={entry}
              answered={entry.replyTo === undefined ? undefined : answered(entry.replyTo)}
              onRetry={() => onRetry(entry.commandId)}
              onDismiss={() => onDismiss(entry.commandId)}
              onSendWithoutQuote={() => onSendWithoutQuote(entry.commandId)}
            />
          </PopIn>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1 },
  /** Messages keep the reading measure, centred, on wide screens (the multi-pane layout is D01 to D05). */
  content: {
    // Clear of the fade at the foot.
    paddingBottom: spacing[5],
    flexGrow: 1,
    justifyContent: 'flex-end',
    width: '100%',
    alignSelf: 'center',
  },
  foot: { position: 'absolute', left: 0, right: 0, bottom: spacing[3], alignItems: 'center' },
  typing: { marginTop: spacing[1], alignSelf: 'flex-start' },
  fromTheirTail: { transformOrigin: 'left bottom' },
  /** From where Send is. */
  fromTheBox: { transformOrigin: 'right bottom' },
});
