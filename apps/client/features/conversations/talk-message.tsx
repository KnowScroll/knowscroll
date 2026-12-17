import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Platform, StyleSheet, View, type HostInstance } from 'react-native';
import {
  capsuleLabel,
  clockTime,
  quoteView,
  shownReactions,
  type QuotableMessage,
  type ReactionWish,
} from '@knowscroll/client-core';
import type { MessageReactionKind, PublicPersonRef } from '@knowscroll/contracts';
import { radius, spacing } from '@knowscroll/design-tokens';
import {
  HoldLayer,
  HoldRing,
  Icon,
  MenuList,
  MenuRow,
  MessageHover,
  QuoteStrip,
  ReactionChips,
  TalkBubble,
  useDisplay,
  useTalkTheme,
  type HoldHandle,
  type Spot,
  type WindowRect,
} from '@knowscroll/ui';
import { MarkedText } from '../talk-search/marked-text';
import { useChatColumn } from './chat-column';
import { ReactorSheet } from './reactor-sheet';
import { useHold } from './use-hold';
import { useSwipeToReply } from './use-swipe-reply';

/** One message that is not removed: what the quote, the reactions and the menu are built from. */
export type AvailableTalkMessage = Extract<QuotableMessage, { status: 'available' }>;

/** What a message says. A card (a shared Reel or Scroll, a snippet) brings its own drawing. */
export type TalkMessageBody =
  { readonly kind: 'text'; readonly text: string } | { readonly kind: 'card'; readonly node: ReactNode };

export interface TalkMessageProps {
  readonly message: AvailableTalkMessage;
  /** Every message the reader holds, so a quote reads the original as it is now. */
  readonly all: readonly QuotableMessage[];
  readonly mine: boolean;
  /** More than one friend talks here (a thread), so in Daylight a friend's bubble has their own colour. */
  readonly group?: boolean;
  /** The reader's public person ID, for "You" in a quote and in the list of who reacted. */
  readonly ownPersonId: string | undefined;
  /** What the reader just chose and the server has not answered yet: it shows at once. */
  readonly wishes: readonly ReactionWish[];
  /** It was just jumped to: a yellow light stands round it for a moment. */
  readonly lit: boolean;
  /** False once the conversation has ended: it can still be read, nothing more can be said or reacted. */
  readonly open: boolean;
  readonly body: TalkMessageBody;
  /** A search opened the chat at this message: what was searched for, to mark it in the words (D-511). */
  readonly found?: string | undefined;
  readonly onReply: (message: AvailableTalkMessage) => void;
  readonly onReact: (message: AvailableTalkMessage, kind: MessageReactionKind, present: boolean) => void;
  /** Reports another person's message; absent for your own. */
  readonly onReport?: ((message: AvailableTalkMessage) => void) | undefined;
  readonly onJump: (sequence: number) => void;
  /** Rows a screen adds to the menu after Copy (a thread's What if…). */
  readonly extraRows?: ((close: () => void) => ReactNode) | undefined;
}

/** The words a person copies from a message: its text, or the note of a card. */
const copyTextOf = (message: AvailableTalkMessage): string => {
  const words = message.body.kind === 'text' ? message.body.text : (message.body.note ?? '');
  return words.trim();
};

/**
 * Whether the person has a mouse, and so a keyboard. Then words can be selected (under a finger that would fight with
 * holding the message, which has Copy) and the menu names its keys.
 */
export const hasMouse = (): boolean =>
  Platform.OS === 'web' && typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover)').matches;

/** Who the reader is, from anything the chat holds of them. */
function ownRef(all: readonly QuotableMessage[], ownPersonId: string | undefined): PublicPersonRef | undefined {
  for (const message of all) {
    if (message.status !== 'available') continue;
    if (message.author.personId === ownPersonId) return message.author;
    for (const reaction of message.reactions ?? [])
      for (const person of reaction.people) if (person.personId === ownPersonId) return person;
  }
  return undefined;
}

/** A card's copy in the hold menu: it can be seen, and nothing in it can be used or is read out a second time. */
function Still({ children }: { readonly children: ReactNode }) {
  const view = useRef<HostInstance>(null);
  useEffect(() => {
    if (Platform.OS === 'web' && view.current !== null) (view.current as unknown as HTMLElement).inert = true;
  }, []);
  return (
    <View ref={view} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {children}
    </View>
  );
}

/** The open menu: where the message was when it opened, and the chat's column if it does not fill the window. */
interface Held {
  readonly at: WindowRect;
  readonly column: WindowRect | undefined;
  /** A finger holds it. It never sees ⋯. */
  readonly byFinger: boolean;
  /** The menu is going, and the message itself shows again under its copy. */
  readonly leaving: boolean;
  /** Reply was chosen: it starts when the menu has gone. */
  readonly replying: boolean;
}

/**
 * One message in Talk: the bubble with its quote and reactions, and every way to act on it. Holding it, a right-click,
 * the ⋯ button, the E key and a screen reader's custom actions open the menu with the five reactions, Reply, Copy and
 * Report; a finger can slide on to a reaction without lifting. A swipe right (touch only), the R key and the Reply row ask
 * to reply. One tap on your own reaction takes it off, a tap on anybody else's says who (D-504). The quote jumps to the
 * original. Reacting and replying never record anything about what the reader has seen.
 */
export function TalkMessage(props: TalkMessageProps) {
  const { message, all, mine, group = false, ownPersonId, wishes, lit, open, body } = props;
  const { onReply, onReact, onReport, onJump } = props;
  const theme = useTalkTheme();
  const { reducedMotion } = useDisplay();
  const column = useChatColumn();
  const place = useRef<HostInstance>(null);
  const menu = useRef<HoldHandle>(null);
  const [held, setHeld] = useState<Held | undefined>(undefined);
  const [landing, setLanding] = useState<{ kind: MessageReactionKind; spot?: Spot } | undefined>(undefined);
  const [who, setWho] = useState(false);

  const openMenu = (byFinger = false) =>
    place.current?.measureInWindow((x, y, width, height) => {
      const opened = { at: { x, y, width, height }, byFinger, leaving: false, replying: false };
      const chat = column?.current;
      if (chat === undefined || chat === null) setHeld({ ...opened, column: undefined });
      else
        chat.measureInWindow((left, top, wide, tall) =>
          setHeld({ ...opened, column: { x: left, y: top, width: wide, height: tall } }),
        );
    });
  /** A right-click on the web opens the same menu as holding; elsewhere there is no such click. */
  const rightClick: object =
    Platform.OS !== 'web'
      ? {}
      : {
          onContextMenu: (event: { preventDefault: () => void }) => {
            event.preventDefault();
            // Android sends this click for a long touch too, and that touch opens the menu itself.
            if (!hold.touching()) openMenu();
          },
        };
  const closeMenu = () => {
    setHeld(undefined);
    setLanding(undefined);
    if (held?.replying === true) onReply(message);
  };
  /** The open menu keeps the cursor to itself, so the reply starts once it has gone. */
  const replyFromMenu = () => {
    setHeld((now) => (now === undefined ? undefined : { ...now, replying: true }));
    menu.current?.leave();
  };
  const hold = useHold({ target: place, menu, onHold: () => openMenu(true) });
  const swipe = useSwipeToReply({ enabled: open, reducedMotion, onReply: () => onReply(message) });

  const quote = message.replyTo === undefined ? undefined : quoteView(message.replyTo, all, ownPersonId);
  const reactions = shownReactions(message, wishes, ownPersonId);
  const given = new Set(reactions.filter((reaction) => reaction.mine).map(({ kind }) => kind));
  if (who && reactions.length === 0) setWho(false);
  const by = group ? message.author.personId : undefined;
  const copyText = copyTextOf(message);
  const name = mine ? 'You' : message.author.displayName;
  const at = new Date(message.recordedAt);
  const spoken = `${name}, ${capsuleLabel(at, new Date())} ${clockTime(at)}`;

  const react = (kind: MessageReactionKind) => {
    const present = !given.has(kind);
    if (present && !reducedMotion) setLanding({ kind });
    onReact(message, kind, present);
  };
  const takeBack = open ? (kind: MessageReactionKind) => onReact(message, kind, false) : undefined;
  const copy = () => void Clipboard.setStringAsync(copyText);
  const jump = quote === undefined || quote.author === undefined ? undefined : () => onJump(quote.sequence);
  const actions = [
    ...(open ? [{ name: 'reply', label: 'Reply' }] : []),
    ...(open ? [{ name: 'react', label: 'React' }] : []),
    ...(copyText === '' ? [] : [{ name: 'copy', label: 'Copy' }]),
    ...(onReport === undefined ? [] : [{ name: 'report', label: 'Report this message' }]),
    ...(jump === undefined ? [] : [{ name: 'original', label: 'Go to the original message' }]),
  ];
  const act = (action: string) => {
    if (action === 'reply') onReply(message);
    else if (action === 'react') openMenu();
    else if (action === 'copy') copy();
    else if (action === 'report') onReport?.(message);
    else if (action === 'original') jump?.();
  };
  const onKeyDown = (event: unknown) => {
    const key = event as {
      key?: string;
      altKey?: boolean;
      ctrlKey?: boolean;
      metaKey?: boolean;
      shiftKey?: boolean;
      target?: unknown;
      currentTarget?: { contains?: (inner: unknown) => boolean };
      preventDefault?: () => void;
    };
    if (key.altKey === true || key.ctrlKey === true || key.metaKey === true) return;
    const letter = key.key?.toLowerCase();
    // Keys pressed in what the message opened arrive here as well. Only the menu's own R means something there.
    const outside = key.currentTarget?.contains?.(key.target) === false;
    if (letter === 'r' && open && (!outside || held !== undefined)) {
      key.preventDefault?.();
      if (outside) replyFromMenu();
      else onReply(message);
    } else if (outside) return;
    else if (letter === 'e' || key.key === 'ContextMenu' || (key.shiftKey === true && key.key === 'F10')) {
      key.preventDefault?.();
      openMenu();
    }
  };

  /** The message itself. `copied` is the one lifted out of the chat by the menu: its quote does not jump. */
  const draw = (copied: boolean) => {
    const quoted =
      quote === undefined ? null : (
        <QuoteStrip
          onOwnBubble={mine}
          author={quote.author}
          preview={quote.preview}
          onJump={copied ? undefined : jump}
          // Holding the quote holds the message; without this, letting go would also jump.
          onLongPress={() => undefined}
        />
      );
    if (body.kind === 'text')
      return (
        <TalkBubble
          mine={mine}
          by={by}
          lit={lit && !copied}
          testID={copied ? 'held-message' : `bubble-${String(message.sequence)}`}
        >
          {quoted}
          <MarkedText
            variant="bubble"
            color={mine ? theme.bubbleOwn.text : theme.bubbleOther.text}
            selectable={!copied && hasMouse()}
            found={props.found}
          >
            {body.text}
          </MarkedText>
        </TalkBubble>
      );
    return (
      <View style={styles.card}>
        {quoted === null ? null : (
          <TalkBubble mine={mine} by={by} tail={false}>
            {quoted}
          </TalkBubble>
        )}
        {copied ? <Still>{body.node}</Still> : body.node}
      </View>
    );
  };

  const placed = (
    <View
      ref={place}
      collapsable={false}
      {...hold.handlers}
      {...rightClick}
      style={[styles.place, held === undefined || held.leaving ? null : styles.lifted]}
      testID={`message-place-${String(message.sequence)}`}
    >
      {body.kind === 'text' ? (
        <View
          accessible={Platform.OS !== 'web'}
          accessibilityLabel={`${spoken}: ${body.text}`}
          accessibilityActions={actions}
          onAccessibilityAction={(event) => act(event.nativeEvent.actionName)}
        >
          {draw(false)}
        </View>
      ) : (
        draw(false)
      )}
      {hold.ring === undefined ? null : <HoldRing at={hold.ring} />}
    </View>
  );

  return (
    <View
      testID={`message-${String(message.sequence)}`}
      style={[styles.row, mine ? styles.end : styles.start]}
      {...swipe.handlers}
      onKeyDown={onKeyDown}
    >
      <Animated.View
        pointerEvents="none"
        testID="reply-arrow"
        aria-hidden
        style={[
          styles.arrow,
          swipe.caught
            ? { backgroundColor: theme.pill.fill, borderColor: theme.pill.fill }
            : { backgroundColor: theme.bar.fill, borderColor: theme.bar.edge },
          { opacity: swipe.arrow },
        ]}
      >
        <Icon name="reply" size={18} color={swipe.caught ? theme.pill.text : theme.bar.text} />
      </Animated.View>
      <Animated.View style={[styles.slide, mine ? styles.end : styles.start, swipe.slide]}>
        {/* A phone's screen reader has every action on the words themselves; a card has no words, so there it keeps ⋯. */}
        {Platform.OS === 'web' || body.kind === 'card' ? (
          <MessageHover
            side={mine ? 'end' : 'start'}
            label={`Options for ${mine ? 'your' : `${message.author.displayName}’s`} message`}
            hint={open ? 'Reply with R, react with E' : undefined}
            onOptions={() => openMenu()}
            menuOpen={held !== undefined && !held.byFinger}
            testID={`message-hover-${String(message.sequence)}`}
          >
            {placed}
          </MessageHover>
        ) : (
          placed
        )}
        <ReactionChips
          reactions={reactions}
          align={mine ? 'end' : 'start'}
          onTakeBack={takeBack}
          onWho={() => setWho(true)}
          landing={landing?.kind}
          onPlace={(spot) => setLanding((now) => (now === undefined ? undefined : { ...now, spot }))}
        />
      </Animated.View>
      <HoldLayer
        ref={menu}
        at={held?.at}
        column={held?.column}
        title="Message options"
        align={mine ? 'end' : 'start'}
        message={draw(true)}
        held={open ? given : undefined}
        onPick={open ? react : undefined}
        landing={landing?.spot}
        onLeave={() => setHeld((now) => (now === undefined ? undefined : { ...now, leaving: true }))}
        onClose={closeMenu}
      >
        <MenuList>
          {open ? (
            <MenuRow
              icon="reply"
              label="Reply"
              {...(hasMouse() ? { keyHint: 'R' } : null)}
              onPress={replyFromMenu}
              testID="menu-reply"
            />
          ) : null}
          {copyText === '' ? null : (
            <MenuRow
              icon="copy"
              label="Copy"
              onPress={() => {
                menu.current?.leave();
                copy();
              }}
              testID="menu-copy"
            />
          )}
          {props.extraRows?.(closeMenu)}
          {onReport === undefined ? null : (
            <MenuRow
              icon="flag"
              label="Report"
              danger
              onPress={() => {
                // At once: a phone cannot open the report while the menu is still leaving.
                closeMenu();
                onReport(message);
              }}
              testID="menu-report"
            />
          )}
        </MenuList>
      </HoldLayer>
      <ReactorSheet
        visible={who}
        reactions={reactions}
        own={ownRef(all, ownPersonId)}
        onTakeBack={takeBack}
        onClose={() => setWho(false)}
      />
    </View>
  );
}

const ARROW = 36;

const styles = StyleSheet.create({
  row: { width: '100%', justifyContent: 'center' },
  slide: { width: '100%' },
  place: { flexShrink: 1, maxWidth: '100%' },
  /** Its copy stands over the dimmed chat meanwhile. */
  lifted: { opacity: 0 },
  card: { gap: spacing[1], maxWidth: '100%' },
  arrow: {
    position: 'absolute',
    left: 0,
    width: ARROW,
    height: ARROW,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  start: { alignItems: 'flex-start' },
  end: { alignItems: 'flex-end' },
});
