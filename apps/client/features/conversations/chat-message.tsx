import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Platform, StyleSheet, View, type HostInstance } from 'react-native';
import { capsuleLabel, clockTime, spokenEmoji, type ShownReaction } from '@knowscroll/client-core';
import { MAX_REACTION_KINDS, type MessageReactionKind, type PublicPersonRef } from '@knowscroll/contracts';
import { radius, spacing } from '@knowscroll/design-tokens';
import {
  BigEmoji,
  HoldLayer,
  CardLight,
  HoldRing,
  Icon,
  MenuList,
  MenuRow,
  MessageHover,
  QuoteStrip,
  ReactionChips,
  TalkBubble,
  Text,
  useDisplay,
  useTalkTheme,
  type HoldHandle,
  type Spot,
  type WindowRect,
} from '@knowscroll/ui';
import { bigEmoji } from '../../providers/emoji';
import { ReactionEmoji, useHeldEmoji } from '../emoji/reaction-emoji';
import { MarkedText } from '../talk-search/marked-text';
import { useChatColumn } from './chat-column';
import { ReactorSheet } from './reactor-sheet';
import { useHold } from './use-hold';
import { useSwipeToReply } from './use-swipe-reply';

/** What a message says. A card (a shared Reel or Scroll, a snippet) brings its own drawing. */
export type ChatMessageBody =
  | {
      readonly kind: 'text';
      readonly text: string;
      /** The same text as it is drawn, where the names in it stand out (a room's mentions). */
      readonly words?: ReactNode;
    }
  | { readonly kind: 'card'; readonly node: ReactNode };

/** The two ways a row ends the menu it stands in. */
export interface MenuEnd {
  /** At once, for a row that opens something else: a phone cannot open that while the menu is still leaving. */
  readonly close: () => void;
  /** The way it came, for a row that is done with a tap. */
  readonly leave: () => void;
}

export interface ChatMessageProps {
  /** Its place in the chat. */
  readonly sequence: number;
  readonly at: Date;
  /** Who wrote it. Where it is spoken, your own is "You". */
  readonly name: string;
  /** What a screen reader hears after the name, when the name does not say enough: a resident is an AI. */
  readonly what?: string | undefined;
  readonly mine: boolean;
  /** Where more than one friend talks: whose words these are, so in Daylight the bubble has their colour. */
  readonly by?: string | undefined;
  /** The colour round a resident's bubble. */
  readonly edge?: string | undefined;
  /** What it answers. */
  readonly quote?:
    { readonly sequence: number; readonly author: string | undefined; readonly preview: string } | undefined;
  readonly reactions: readonly ShownReaction[];
  /** The reader, for "You" in the list of who reacted. */
  readonly own: PublicPersonRef | undefined;
  readonly body: ChatMessageBody;
  /** The words Copy takes; empty for a card without any, and then there is no Copy. */
  readonly copyText: string;
  /** It was just jumped to: a yellow light stands round it for a moment. */
  readonly lit: boolean;
  /** A search opened the chat at this message: what was searched for, to mark it in the words (D-511). */
  readonly found?: string | undefined;
  /** Absent when nothing more can be said here. */
  readonly onReply?: (() => void) | undefined;
  /** Absent when nobody can react here: what is there is still shown. */
  readonly onReact?: ((kind: MessageReactionKind, present: boolean) => void) | undefined;
  /** Absent for your own. */
  readonly onReport?: (() => void) | undefined;
  readonly onJump: (sequence: number) => void;
  /** The rows between Copy and Report that only this kind of chat has. Absent when there are none for this message. */
  readonly rows?: ((menu: MenuEnd) => ReactNode) | undefined;
}

/**
 * Whether the person has a mouse, and so a keyboard. Then words can be selected (under a finger that would fight with
 * holding the message, which has Copy) and the menu names its keys.
 */
export const hasMouse = (): boolean =>
  Platform.OS === 'web' && typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover)').matches;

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

/** The rows of one kind of chat, in the menu. */
function OwnRows({ draw, ...end }: MenuEnd & { readonly draw: (menu: MenuEnd) => ReactNode }) {
  return draw(end);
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
 * One message of a chat, whoever may write there: the bubble with its quote and reactions, and every way to act on it.
 * Holding it, a right-click, the ⋯ button, the E key and a screen reader's custom actions open the menu with the five
 * reactions and a + for any other emoji (D-516), Reply, Copy, the rows of its own chat and Report; a finger can slide on to a reaction without lifting. A swipe
 * right (touch only), the R key and the Reply row ask to reply. One tap on your own reaction takes it off, a tap on anybody
 * else's says who (D-504). The quote jumps to the original. What cannot be done here is not offered, and a message with
 * nothing to offer has no menu. Reacting and replying never record anything about what the reader has seen.
 */
export function ChatMessage(props: ChatMessageProps) {
  const { sequence, at, name, what, mine, by, edge, quote, reactions, body, copyText, lit, rows } = props;
  const { onReply, onReact, onReport, onJump } = props;
  const theme = useTalkTheme();
  const { reducedMotion } = useDisplay();
  const column = useChatColumn();
  const emoji = useHeldEmoji();
  const place = useRef<HostInstance>(null);
  const menu = useRef<HoldHandle>(null);
  const [held, setHeld] = useState<Held | undefined>(undefined);
  const [landing, setLanding] = useState<{ kind: MessageReactionKind; spot?: Spot } | undefined>(undefined);
  const [who, setWho] = useState(false);
  /** A reaction was refused, because the message has twenty different ones. */
  const [full, setFull] = useState(false);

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
    setFull(false);
    setLanding(undefined);
    if (held?.replying === true) onReply?.();
  };
  /** The open menu keeps the cursor to itself, so the reply starts once it has gone. */
  const replyFromMenu = () => {
    setHeld((now) => (now === undefined ? undefined : { ...now, replying: true }));
    menu.current?.leave();
  };
  const hold = useHold({ target: place, menu, onHold: () => openMenu(true) });
  const swipe = useSwipeToReply({ enabled: onReply !== undefined, reducedMotion, onReply: () => onReply?.() });

  const given = new Set(reactions.filter((reaction) => reaction.mine).map(({ kind }) => kind));
  /** A message takes twenty different reactions. One that is there can always be joined, and taken back. */
  const canGive = (kind: MessageReactionKind) => {
    const can = reactions.length < MAX_REACTION_KINDS || reactions.some((reaction) => reaction.kind === kind);
    setFull(!can);
    return can;
  };
  if (who && reactions.length === 0) setWho(false);
  const offers =
    onReply !== undefined || onReact !== undefined || copyText !== '' || onReport !== undefined || rows !== undefined;
  const writer = mine ? 'You' : what === undefined ? name : `${name}, ${what}`;
  const spoken = `${writer}, ${capsuleLabel(at, new Date())} ${clockTime(at)}`;

  const react = (kind: MessageReactionKind) => {
    const present = !given.has(kind);
    if (present && !reducedMotion) setLanding({ kind });
    onReact?.(kind, present);
  };
  /** One of all emoji. It pops up on the message; only the five fly there, from their place in the pill. */
  const reactWith = (kind: MessageReactionKind) => {
    if (!canGive(kind)) return false;
    if (!given.has(kind)) onReact?.(kind, true);
    menu.current?.leave();
    return true;
  };
  const copy = () => void Clipboard.setStringAsync(copyText);
  const jump = quote === undefined || quote.author === undefined ? undefined : () => onJump(quote.sequence);
  const actions = [
    ...(onReply === undefined ? [] : [{ name: 'reply', label: 'Reply' }]),
    ...(onReact === undefined ? [] : [{ name: 'react', label: 'React' }]),
    ...(copyText === '' ? [] : [{ name: 'copy', label: 'Copy' }]),
    ...(rows === undefined ? [] : [{ name: 'more', label: 'More for this message' }]),
    ...(onReport === undefined ? [] : [{ name: 'report', label: 'Report this message' }]),
    ...(jump === undefined ? [] : [{ name: 'original', label: 'Go to the original message' }]),
  ];
  const act = (action: string) => {
    if (action === 'reply') onReply?.();
    else if (action === 'react' || action === 'more') openMenu();
    else if (action === 'copy') copy();
    else if (action === 'report') onReport?.();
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
    if (letter === 'r' && onReply !== undefined && (!outside || held !== undefined)) {
      key.preventDefault?.();
      if (outside) replyFromMenu();
      else onReply();
    } else if (outside || !offers) return;
    else if (letter === 'e' || key.key === 'ContextMenu' || (key.shiftKey === true && key.key === 'F10')) {
      key.preventDefault?.();
      openMenu();
    }
  };

  const big = body.kind === 'text' ? bigEmoji(body.text) : undefined;
  const words = (copied: boolean) => ({
    variant: 'bubble' as const,
    color: mine ? theme.bubbleOwn.text : theme.bubbleOther.text,
    selectable: !copied && hasMouse(),
  });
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
    if (body.kind === 'text' && big === undefined)
      return (
        <TalkBubble
          mine={mine}
          by={by}
          edge={edge}
          lit={lit && !copied}
          testID={copied ? 'held-message' : `bubble-${String(sequence)}`}
        >
          {quoted}
          {body.words === undefined ? (
            <MarkedText {...words(copied)} found={props.found}>
              {body.text}
            </MarkedText>
          ) : (
            <Text {...words(copied)}>{body.words}</Text>
          )}
        </TalkBubble>
      );
    return (
      <View
        style={[styles.card, big !== undefined && mine ? styles.end : null]}
        testID={big === undefined ? undefined : copied ? 'held-message' : `bubble-${String(sequence)}`}
      >
        {quoted === null ? null : (
          <TalkBubble mine={mine} by={by} edge={edge} tail={false}>
            {quoted}
          </TalkBubble>
        )}
        {big !== undefined ? (
          <BigEmoji looks={big} mine={mine} />
        ) : body.kind === 'text' ? null : copied ? (
          <Still>{body.node}</Still>
        ) : (
          body.node
        )}
        <CardLight lit={lit && !copied} />
      </View>
    );
  };

  const placed = (
    <View
      ref={place}
      collapsable={false}
      {...(offers ? hold.handlers : null)}
      {...(offers ? rightClick : null)}
      style={[styles.place, held === undefined || held.leaving ? null : styles.lifted]}
      testID={`message-place-${String(sequence)}`}
    >
      {body.kind === 'text' ? (
        <View
          accessible={Platform.OS !== 'web'}
          accessibilityLabel={`${spoken}: ${spokenEmoji(body.text)}`}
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
      testID={`message-${String(sequence)}`}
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
        {offers && (Platform.OS === 'web' || body.kind === 'card') ? (
          <MessageHover
            side={mine ? 'end' : 'start'}
            label={`Options for ${mine ? 'your' : `${name}’s`} message`}
            hint={onReply === undefined ? undefined : 'Reply with R, react with E'}
            onOptions={() => openMenu()}
            menuOpen={held !== undefined && !held.byFinger}
            testID={`message-hover-${String(sequence)}`}
          >
            {placed}
          </MessageHover>
        ) : (
          placed
        )}
        <ReactionChips
          reactions={reactions}
          align={mine ? 'end' : 'start'}
          onTakeBack={onReact === undefined ? undefined : (kind) => onReact(kind, false)}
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
        held={onReact === undefined ? undefined : given}
        onPick={onReact === undefined ? undefined : react}
        canPick={canGive}
        emoji={
          onReact === undefined
            ? undefined
            : {
                ...emoji,
                picker: (
                  <ReactionEmoji place={emoji} full={full} onPick={reactWith} onClose={() => menu.current?.leave()} />
                ),
              }
        }
        landing={landing?.spot}
        onLeave={() => setHeld((now) => (now === undefined ? undefined : { ...now, leaving: true }))}
        onClose={closeMenu}
      >
        <MenuList>
          {onReply === undefined ? null : (
            <MenuRow
              icon="reply"
              label="Reply"
              {...(hasMouse() ? { keyHint: 'R' } : null)}
              onPress={replyFromMenu}
              testID="menu-reply"
            />
          )}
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
          {rows === undefined ? null : <OwnRows draw={rows} close={closeMenu} leave={() => menu.current?.leave()} />}
          {onReport === undefined ? null : (
            <MenuRow
              icon="flag"
              label="Report"
              danger
              onPress={() => {
                // At once: a phone cannot open the report while the menu is still leaving.
                closeMenu();
                onReport();
              }}
              testID="menu-report"
            />
          )}
        </MenuList>
      </HoldLayer>
      <ReactorSheet
        visible={who}
        reactions={reactions}
        own={props.own}
        onReact={onReact}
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
