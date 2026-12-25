import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { borderWidth, breakpoints, radius, spacing, talkTiming, universe } from '@knowscroll/design-tokens';
import { EmojiWords, useEmoji } from '../emoji';
import { IconButton } from '../actions/icon-button';
import { useDisplay } from '../display/display';
import { useFocusRing } from '../display/focus-ring';
import { FadeIn } from '../motion';
import { Text } from '../text/text';
import { TalkButton } from './talk-button';
import { glassBlur } from './glass';
import { useTalkTheme } from './talk-theme';

/** Radius of a bubble, and of its tail: the corner on the side of whoever wrote it. */
const BUBBLE_RADIUS = 20;
const TAIL_RADIUS = 6;
/** The widest a bubble grows on a phone and on a desktop, so lines stay short. */
const BUBBLE_MAX_WIDTH = { phone: 286, desktop: 430 };
/** How far the light round a lit bubble stands out. */
const LIGHT = 3;
/** How thick a resident's colour is round its bubble. */
const EDGE = 2.5;

export interface TalkBubbleProps {
  readonly mine: boolean;
  /** In a group, the public person id of the friend whose words these are: in Daylight the bubble takes their colour. */
  readonly by?: string | undefined;
  /** A colour round it: a resident's, whose words are never a person's (D-513). */
  readonly edge?: string | undefined;
  /** False for words that go on into a card under them. */
  readonly tail?: boolean;
  /** It was just jumped to: a yellow light stands round it for a moment. */
  readonly lit?: boolean | undefined;
  /** A message that did not go: only an outline, so it never reads as sent. */
  readonly failed?: boolean;
  readonly children: ReactNode;
  readonly testID?: string;
}

/**
 * A message bubble in the Talk theme: paper (white in Daylight) and ink for other people, cobalt for you, both with the
 * chunky offset shadow. It draws the surface only; its words and any quote are children. The words of one that did not go
 * stand on the ground (`theme.text`).
 */
export function TalkBubble({
  mine,
  by,
  edge,
  tail = true,
  lit = false,
  failed = false,
  children,
  testID,
}: TalkBubbleProps) {
  const theme = useTalkTheme();
  const { width } = useDisplay();
  const look = mine ? theme.bubbleOwn : theme.bubbleOther;
  const squared: ViewStyle = mine ? { borderBottomRightRadius: TAIL_RADIUS } : { borderBottomLeftRadius: TAIL_RADIUS };
  return (
    <View
      testID={testID}
      style={[
        styles.bubble,
        { maxWidth: width >= breakpoints.desktopMin ? BUBBLE_MAX_WIDTH.desktop : BUBBLE_MAX_WIDTH.phone },
        tail ? squared : null,
        failed
          ? [styles.outline, { borderColor: theme.danger }]
          : {
              backgroundColor: mine || by === undefined ? look.fill : theme.groupBubble(by),
              boxShadow: look.shadow,
              borderColor: edge ?? look.edge,
            },
        edge === undefined ? null : styles.edged,
      ]}
    >
      {children}
      <FadeIn
        show={lit}
        leaveFor={talkTiming.lightUp.out}
        testID="bubble-light"
        style={[styles.light, edge === undefined ? null : styles.lightOnEdge, tail ? squared : null]}
      >
        {null}
      </FadeIn>
    </View>
  );
}

/** The same yellow light round a card in the chat. It stands in the card's own view and takes no presses. */
export function CardLight({ lit }: { readonly lit: boolean }) {
  return (
    <FadeIn
      show={lit}
      leaveFor={talkTiming.lightUp.out}
      testID="bubble-light"
      style={[styles.light, styles.lightOnCard]}
    >
      {null}
    </FadeIn>
  );
}

/**
 * A day's capsule: glass over the sky, one per day ("TODAY", "YESTERDAY", "SUN 26 OCT"). A heading, so
 * a screen reader can move between days.
 */
export function DateCapsule({ label }: { readonly label: string }) {
  const theme = useTalkTheme();
  return (
    <View
      style={[styles.capsule, { backgroundColor: theme.capsule.fill, borderColor: theme.capsule.edge }, glassBlur()]}
    >
      <Text variant="monoXs" heading={2} color={theme.capsule.text} align="center">
        {label}
      </Text>
    </View>
  );
}

export interface QuoteStripProps {
  /** Which bubble the strip sits in: it takes that bubble's quote colours. */
  readonly onOwnBubble: boolean;
  /** Who wrote the original, or nothing once it was removed. */
  readonly author: string | undefined;
  readonly preview: string;
  /** Jumps to the original and lights it. Absent when there is nowhere to go: it was removed, or this is only a copy. */
  readonly onJump: (() => void) | undefined;
  /** A long press on the strip is a long press on the bubble: it opens the message menu. */
  readonly onLongPress?: (() => void) | undefined;
}

/**
 * The quote inside a reply bubble (T3 kit): a 4 px cobalt bar, the author and one line of the
 * original. It is a button that jumps to the original; if that was removed it says so and does not.
 */
export function QuoteStrip({ onOwnBubble, author, preview, onJump, onLongPress }: QuoteStripProps) {
  const theme = useTalkTheme();
  const look = onOwnBubble ? theme.quoteOnOwn : theme.quoteOnOther;
  const focus = useFocusRing('onLight');
  const { say } = useEmoji();
  const removed = author === undefined;
  const label = removed
    ? 'Reply to a message that was removed'
    : `Reply to ${author}: ${say(preview)}.${onJump === undefined ? '' : ' Go to the original message'}`;
  const body = (
    <>
      <View style={[styles.quoteBar, { backgroundColor: look.bar }]} />
      <View style={styles.quoteWords}>
        <Text variant="metaS" color={look.text} numberOfLines={1}>
          {removed ? 'Original message removed' : author}
        </Text>
        {removed ? null : (
          <Text variant="meta" color={look.text} numberOfLines={1}>
            <EmojiWords variant="meta">{preview === '' ? 'A shared Reel or Scroll' : preview}</EmojiWords>
          </Text>
        )}
      </View>
    </>
  );
  if (onJump === undefined)
    return (
      <View
        accessible
        accessibilityLabel={label}
        style={[styles.quote, { backgroundColor: look.fill }]}
        testID="quote-strip"
      >
        {body}
      </View>
    );
  return (
    <Pressable
      {...focus.props}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onJump}
      onLongPress={onLongPress}
      delayLongPress={talkTiming.hold}
      style={[styles.quote, { backgroundColor: look.fill }, focus.style]}
      testID="quote-strip"
    >
      {body}
    </Pressable>
  );
}

export interface ReplyChipProps {
  readonly author: string;
  readonly preview: string;
  readonly onCancel: () => void;
}

/** "Replying to Ravi Menon" above the message box: a cobalt bar, the sender and one line; ✕ or Esc cancels. */
export function ReplyChip({ author, preview, onCancel }: ReplyChipProps) {
  const theme = useTalkTheme();
  return (
    <ReplyBar bar={theme.quoteOnOther.bar} testID="reply-chip">
      <View style={styles.quoteWords}>
        <Text variant="metaS" color={theme.bar.text} numberOfLines={1}>
          {`Replying to ${author}`}
        </Text>
        <Text variant="meta" color={theme.bar.text} numberOfLines={1}>
          <EmojiWords variant="meta">{preview === '' ? 'A shared Reel or Scroll' : preview}</EmojiWords>
        </Text>
      </View>
      <CancelReply onCancel={onCancel} />
    </ReplyBar>
  );
}

export interface ReplyGoneProps {
  /** Sends what is in the box as a message of its own. Absent while the box is empty. */
  readonly onSend?: (() => void) | undefined;
  readonly onCancel: () => void;
}

/** Above the message box when the message being answered was removed meanwhile. What the person wrote stays in the box. */
export function ReplyGone({ onSend, onCancel }: ReplyGoneProps) {
  const theme = useTalkTheme();
  return (
    <ReplyBar bar={theme.danger} testID="reply-gone">
      <View style={styles.quoteWords}>
        <Text variant="meta" color={theme.bar.text}>
          The message you answered was removed.
        </Text>
      </View>
      {onSend === undefined ? (
        <CancelReply onCancel={onCancel} />
      ) : (
        <TalkButton label="Send without it" onPress={onSend} />
      )}
    </ReplyBar>
  );
}

function ReplyBar({
  bar,
  testID,
  children,
}: {
  readonly bar: string;
  readonly testID: string;
  readonly children: ReactNode;
}) {
  const theme = useTalkTheme();
  return (
    <View
      style={[styles.reply, { backgroundColor: theme.bar.fill, borderColor: theme.bar.edge }, glassBlur()]}
      testID={testID}
    >
      <View style={[styles.replyBar, { backgroundColor: bar }]} />
      {children}
    </View>
  );
}

function CancelReply({ onCancel }: { readonly onCancel: () => void }) {
  const theme = useTalkTheme();
  return (
    <IconButton
      icon="close"
      label="Cancel reply"
      variant="plain"
      surface={theme.surface}
      color={theme.bar.text}
      size={44}
      onPress={onCancel}
    />
  );
}

const styles = StyleSheet.create({
  bubble: {
    borderRadius: BUBBLE_RADIUS,
    borderWidth: borderWidth.hairline,
    paddingHorizontal: 15,
    paddingTop: 10,
    paddingBottom: 11,
    gap: spacing[2],
  },
  /** As big as a bubble with its thinner edge. */
  outline: {
    backgroundColor: 'transparent',
    borderWidth: borderWidth.regular,
    paddingHorizontal: 14,
    paddingTop: 9,
    paddingBottom: 10,
  },
  /** As big as a bubble without the edge. */
  edged: {
    borderWidth: EDGE,
    paddingHorizontal: 15 + borderWidth.hairline - EDGE,
    paddingTop: 10 + borderWidth.hairline - EDGE,
    paddingBottom: 11 + borderWidth.hairline - EDGE,
  },
  light: {
    position: 'absolute',
    top: -LIGHT - borderWidth.hairline,
    right: -LIGHT - borderWidth.hairline,
    bottom: -LIGHT - borderWidth.hairline,
    left: -LIGHT - borderWidth.hairline,
    borderRadius: BUBBLE_RADIUS + LIGHT,
    borderWidth: LIGHT,
    borderColor: universe.focus,
    boxShadow: '0px 0px 34px 6px rgba(255,228,77,0.38)',
    pointerEvents: 'none',
  },
  lightOnCard: { top: -LIGHT, right: -LIGHT, bottom: -LIGHT, left: -LIGHT, borderRadius: radius.panel + LIGHT },
  lightOnEdge: { top: -LIGHT - EDGE, right: -LIGHT - EDGE, bottom: -LIGHT - EDGE, left: -LIGHT - EDGE },
  capsule: {
    alignSelf: 'center',
    borderRadius: radius.pill,
    borderWidth: borderWidth.hairline,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[1],
  },
  quote: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: spacing[2],
    borderRadius: radius.md,
    overflow: 'hidden',
    paddingRight: spacing[2],
    minHeight: 40,
  },
  quoteBar: { width: 4, borderRadius: 2 },
  quoteWords: { flexShrink: 1, flexGrow: 1, paddingVertical: spacing[1], gap: 1 },
  reply: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2.5'],
    borderRadius: 18,
    borderWidth: borderWidth.hairline,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 8,
    minHeight: 62,
  },
  replyBar: { width: 3, borderRadius: 2, alignSelf: 'stretch' },
});
