import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import type { ConversationContentProjection } from '@knowscroll/contracts';
import { clockTime, type OutgoingMessage, type QuoteView } from '@knowscroll/client-core';
import { borderWidth, content, layout, radius, spacing, universe } from '@knowscroll/design-tokens';
import {
  BigEmoji,
  EmojiWords,
  Button,
  FadeIn,
  Icon,
  printedSurface,
  QuoteStrip,
  SlideIn,
  TalkBubble,
  TalkButton,
  Tag,
  Text,
  useDisplay,
  useTalkTheme,
} from '@knowscroll/ui';
import { bigEmoji } from '../../providers/emoji';
import { useChatSides } from './use-chat-sides';
import { WorkPaper } from './work-card';

/**
 * A Reel or Scroll in a room's feed (T3 kit: paper, a chunky shadow). It shows only public metadata and is never playback
 * or proof that anyone watched: opening it takes the reader to the content's own page, where their own encounter begins.
 * A corrected card says so and opens the updated version; a withdrawn one stays as a quiet note. A chat's own shared card
 * is `WorkCard`.
 */
export function ContentCard({ card }: { readonly card: ConversationContentProjection }) {
  const router = useRouter();
  if (card.status === 'unavailable')
    return (
      <View style={[styles.card, styles.unavailable]} {...printedSurface()}>
        <Tag variant="neutral" label="Unavailable" />
        <Text variant="bodyS" color={universe.ink}>
          This content is no longer available.
        </Text>
        <Text variant="meta" color={universe.ink2}>
          The message stays; the content doesn’t.
        </Text>
      </View>
    );
  const metadata = card.status === 'available' ? card.metadata : card.current.metadata;
  const word = metadata.kind === 'reel' ? 'Reel' : 'Scroll';
  const open = card.status === 'corrected' ? `Open updated ${word}` : `Open ${word}`;
  const path = `/${metadata.kind}/${card.target.assetId}`;
  return (
    // A shared Reel or Scroll is a paper card on either ground (D-145), so its words keep their ink (#666).
    <View style={styles.card} {...printedSurface()}>
      <View style={styles.cardTop}>
        <Tag variant="neutral" label={word} />
        {card.status === 'corrected' ? <Tag variant="corrected" label="Updated" /> : null}
      </View>
      <View style={styles.cardBody}>
        <Text variant="bodyS" color={universe.ink} numberOfLines={3}>
          {metadata.title}
        </Text>
        {metadata.summary === '' ? null : (
          <Text variant="meta" color={universe.ink2} numberOfLines={2}>
            {metadata.summary}
          </Text>
        )}
        <View style={styles.cardActions}>
          <Button
            label={open}
            size="sm"
            variant="ink"
            role="link"
            href={path}
            onPress={() => router.push(path)}
            accessibilityHint={
              card.status === 'corrected' ? 'Opens the revised version, not the one first shared' : undefined
            }
          />
        </View>
      </View>
    </View>
  );
}

/**
 * C02 and C04: the line between what the person had read and what arrived while their connection
 * was lost. It is placed, never scrolled to, so a reader higher up keeps their place.
 */
export function AwayDivider() {
  const theme = useTalkTheme();
  return (
    <View style={styles.away} accessibilityLiveRegion="polite" testID="away-divider">
      <View style={[styles.awayRule, { backgroundColor: theme.textQuiet }]} />
      <Text variant="monoXs" color={theme.textQuiet}>
        WHILE YOU WERE AWAY
      </Text>
      <View style={[styles.awayRule, { backgroundColor: theme.textQuiet }]} />
    </View>
  );
}

/** The dot of the line: a still core with one ring that spreads and fades; under reduced motion the ring holds still. */
function RippleDot({ colour }: { readonly colour: string }) {
  const { reducedMotion } = useDisplay();
  const [spread] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reducedMotion) {
      spread.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.timing(spread, {
        toValue: 1,
        duration: 1600,
        easing: (progress) => 1 - (1 - progress) ** 2,
        useNativeDriver: Platform.OS !== 'web',
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reducedMotion, spread]);
  const scale = spread.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] });
  const opacity = spread.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] });
  return (
    <View style={styles.dotBox} aria-hidden testID="new-since-dot">
      <Animated.View
        style={[
          styles.dotRing,
          { borderColor: colour, opacity: reducedMotion ? 0.5 : opacity, transform: [{ scale }] },
        ]}
      />
      <View style={[styles.dotCore, { backgroundColor: colour }]} />
    </View>
  );
}

/**
 * "New since you were here": the line under which sit the messages others wrote after the position the person had
 * read to when they opened the chat. The position is their own and is never shown to anyone. The chat opens on it when
 * what is new does not fit the window.
 */
export function NewSinceLine() {
  const theme = useTalkTheme();
  const colour = theme.newSince;
  return (
    <View style={styles.away} accessibilityLiveRegion="polite" testID="new-since-divider">
      <RippleDot colour={colour} />
      <Text variant="monoXs" color={colour}>
        NEW SINCE YOU WERE HERE
      </Text>
      <View style={[styles.awayRule, { backgroundColor: colour }]} />
    </View>
  );
}

/** Messages are missing here, between a place far back that a search opened and the newest ones (D-511). */
export function MissingMessages({ busy, onShow }: { readonly busy: boolean; readonly onShow: () => void }) {
  return (
    <View style={styles.missing} testID="messages-between">
      <Button
        label="Show the messages in between"
        size="sm"
        variant="space"
        surface={useTalkTheme().surface}
        busy={busy}
        busyLabel="Loading"
        onPress={onShow}
      />
    </View>
  );
}

/** A message that was removed keeps its place as a quiet note: nothing of what it said, and nothing of who. */
export function RemovedMessage({
  mine = false,
  words = 'Message removed',
}: {
  readonly mine?: boolean;
  readonly words?: string;
}) {
  const theme = useTalkTheme();
  return (
    <View
      style={[
        styles.removed,
        mine ? styles.mine : styles.theirs,
        { backgroundColor: theme.capsule.fill, borderColor: theme.capsule.edge },
      ]}
    >
      <Text variant="meta" color={theme.capsule.text}>
        {words}
      </Text>
    </View>
  );
}

/**
 * The time under the last message of a run, on the side its bubbles sit. Under the person's own latest in a direct chat it
 * adds "Sent", or "Seen" once the other person has read to it and the server says so (SEEN, D-066); the new word fades in.
 */
export function RunTime({
  at,
  mine,
  delivery,
}: {
  readonly at: Date;
  readonly mine: boolean;
  readonly delivery?: 'Sent' | 'Seen' | undefined;
}) {
  const theme = useTalkTheme();
  const [first] = useState(delivery);
  return (
    <FadeIn key={delivery} arrives={delivery !== first} style={[styles.time, mine ? styles.timeMine : null]}>
      <Text variant="monoXs" color={theme.textFaint} testID="message-time">
        {delivery === undefined ? clockTime(at) : `${clockTime(at)} · ${delivery}`}
      </Text>
    </FadeIn>
  );
}

/** How long a message may be on its way before it says so: most are there sooner. */
const SLOW = 800;

/** A message the person is sending: one bubble through every try, a quiet word under it, and the way out of a failure. */
export function OutgoingBubble({
  entry,
  answered,
  onRetry,
  onDismiss,
  onSendWithoutQuote,
}: {
  readonly entry: OutgoingMessage;
  /** The message this one answers, as the chat holds it now. */
  readonly answered: QuoteView | undefined;
  readonly onRetry: () => void;
  readonly onDismiss: () => void;
  /** Sends a refused reply as a plain message: its original is gone for the reader, so it can never be sent with the quote. */
  readonly onSendWithoutQuote: () => void;
}) {
  const theme = useTalkTheme();
  const { status, replyTo } = entry;
  const failed = status === 'unconfirmed' || status === 'not_sent';
  const answerGone =
    status === 'not_sent' && replyTo !== undefined && answered !== undefined && answered.author === undefined;
  const big = entry.body.kind === 'text' ? bigEmoji(entry.body.text) : undefined;
  const quote =
    answered?.author === undefined ? null : (
      <QuoteStrip onOwnBubble author={answered.author} preview={answered.preview} onJump={undefined} />
    );
  return (
    <View style={styles.sending} testID="outgoing-message">
      {entry.body.kind === 'text' ? (
        <View style={status === 'waiting' ? styles.waiting : null} testID="outgoing-words">
          {big !== undefined && quote === null ? null : (
            <TalkBubble mine failed={failed} tail={big === undefined}>
              {quote}
              {big === undefined ? (
                <Text variant="bubble" color={failed ? theme.text : theme.bubbleOwn.text}>
                  <EmojiWords variant="bubble">{entry.body.text}</EmojiWords>
                </Text>
              ) : null}
            </TalkBubble>
          )}
          {big === undefined ? null : <BigEmoji looks={big} mine />}
        </View>
      ) : entry.shows === undefined ? null : (
        <View style={status === 'waiting' ? styles.waiting : null} testID="outgoing-card">
          <WorkPaper assetId={entry.body.target.assetId} metadata={entry.shows} note={entry.body.note} />
        </View>
      )}
      {/* One place for every state: a screen reader only hears what changes in a place it already knows. */}
      <View
        style={failed ? styles.failure : [styles.time, styles.timeMine]}
        accessibilityLiveRegion="polite"
        testID="outgoing-word"
      >
        {failed ? (
          <>
            <Icon name="alert" size={17} color={theme.danger} />
            <Text variant="uiS" color={theme.danger} style={styles.shrinks}>
              {!answerGone
                ? 'Didn’t send.'
                : answered.blocked === true
                  ? 'You blocked the person you answered.'
                  : 'The message you answered was removed.'}
            </Text>
            {answerGone ? (
              <TalkButton label="Send without it" onPress={onSendWithoutQuote} />
            ) : (
              <TalkButton label="Try again" icon="retry" onPress={onRetry} />
            )}
            <TalkButton label="Remove" quiet onPress={onDismiss} />
          </>
        ) : (
          <FadeIn key={status} delay={status === 'waiting' ? 0 : SLOW}>
            <Text variant="monoXs" color={theme.textFaint}>
              {status === 'waiting' ? 'Waiting to send' : 'Sending…'}
            </Text>
          </FadeIn>
        )}
      </View>
    </View>
  );
}

/** There is no connection: a note over the top of the chat. What the person writes meanwhile waits (D-504). */
export function ConnectionPill({ show, top }: { readonly show: boolean; readonly top: number }) {
  const theme = useTalkTheme();
  return (
    <View
      style={[styles.pillPlace, { top }]}
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      testID="connection-place"
    >
      <SlideIn
        from="top"
        show={show}
        testID="no-connection"
        style={[
          styles.pill,
          { backgroundColor: theme.pill.fill, borderColor: theme.pill.edge, boxShadow: theme.menu.shadow },
        ]}
      >
        <Icon name="wifiOff" size={18} color={theme.pill.text} />
        <Text variant="uiS" color={theme.pill.text} style={styles.shrinks}>
          No connection. We’ll send when you’re back.
        </Text>
      </SlideIn>
    </View>
  );
}

/** Where the message box was, once nothing more can be said here. */
export function EndedNote({ children }: { readonly children: string | undefined }) {
  const theme = useTalkTheme();
  const sides = useChatSides().box;
  return (
    <View accessibilityLiveRegion="polite" testID="ended-place">
      {children === undefined ? null : (
        <View style={[styles.endedPlace, { paddingHorizontal: sides }]}>
          <View style={[styles.ended, { backgroundColor: theme.bar.fill, borderColor: theme.bar.edge }]}>
            <Text variant="bodyS" color={theme.bar.text} align="center">
              {children}
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  missing: { alignItems: 'center', marginVertical: spacing[4] },
  away: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    marginTop: spacing['3.5'],
    marginBottom: spacing[1],
  },
  awayRule: { flex: 1, height: borderWidth.hairline },
  dotBox: { width: 12, height: 12, alignItems: 'center', justifyContent: 'center' },
  dotCore: { width: 8, height: 8, borderRadius: 4 },
  dotRing: { position: 'absolute', width: 8, height: 8, borderRadius: 4, borderWidth: 1 },
  mine: { alignSelf: 'flex-end' },
  theirs: { alignSelf: 'flex-start' },
  time: { marginTop: 5, marginBottom: 2, marginHorizontal: 3, alignSelf: 'flex-start', minHeight: 12 },
  timeMine: { alignSelf: 'flex-end' },
  sending: { alignSelf: 'flex-end', alignItems: 'flex-end', marginTop: spacing[1], maxWidth: '100%' },
  waiting: { opacity: 0.82 },
  removed: {
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[1],
  },
  failure: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    marginTop: spacing[1],
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
  },
  shrinks: { flexShrink: 1 },
  pillPlace: {
    position: 'absolute',
    left: spacing[4],
    right: spacing[4],
    alignItems: 'center',
    zIndex: 1,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    minHeight: 40,
    maxWidth: '100%',
    paddingLeft: spacing[3],
    paddingRight: spacing[4],
    paddingVertical: spacing[2],
    borderRadius: 20,
    borderWidth: borderWidth.hairline,
  },
  endedPlace: { paddingTop: spacing[2], paddingBottom: spacing[5] },
  ended: {
    width: '100%',
    maxWidth: layout.measureDesktop,
    alignSelf: 'center',
    borderRadius: 22,
    borderWidth: borderWidth.hairline,
    paddingHorizontal: 18,
    paddingVertical: spacing['3.5'],
  },
  card: {
    width: 280,
    maxWidth: '100%',
    borderRadius: 22,
    backgroundColor: universe.paper,
    boxShadow: universe.shadow.card,
    overflow: 'hidden',
  },
  unavailable: {
    borderWidth: borderWidth.regular,
    borderStyle: 'dashed',
    borderColor: content.muted,
    padding: spacing[4],
    gap: spacing[2],
  },
  cardTop: {
    flexDirection: 'row',
    gap: spacing[2],
    padding: spacing[3],
    backgroundColor: universe.orange,
    minHeight: 48,
    alignItems: 'flex-start',
  },
  cardBody: { padding: spacing[4], gap: spacing[2], alignItems: 'flex-start' },
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
});
