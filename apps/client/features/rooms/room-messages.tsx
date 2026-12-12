import { useState, type ReactNode, type RefObject } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import {
  dayKey,
  dayLabel,
  feedAuthorName,
  heldReactions,
  RESIDENTS_WAIT_LINE,
  residentsWaiting,
  roomQuoteView,
  asksAPersonIn,
  sceneQuietWords,
  type AvailableRoomMessage,
  type OutgoingRoomMessage,
  type ReelAsk,
  type PointedAsk,
  type RoomDiscussionController,
  type RoomDiscussionState,
  type RoomQuoteView,
} from '@knowscroll/client-core';
import type {
  ConversationContentProjection,
  RoomReelState,
  MessageReactionKind,
  RoomDiscussionSummary,
  RoomMessage,
  ThreadEpisode,
} from '@knowscroll/contracts';
import { ROOM_NOT_COVERED_LINE } from '@knowscroll/contracts';
import { borderWidth, content, layout, radius, spacing, status } from '@knowscroll/design-tokens';
import { Button, IconButton, QuoteStrip, ReactionPill, Tag, Text, useDisplay } from '@knowscroll/ui';
import { ReactorSheet } from '../conversations/reactor-sheet';
import { useMessageJump } from '../conversations/use-message-jump';
import { SnippetCard } from '../threads/snippet-card';
import { residentColourOf } from './identity/room-emblem';
import { useGroundColour, useGroundInk, useQuietButton } from './identity/room-ground';
import { mentionedWords } from './mention-words';
import { PostedReelCard, ReelRequest } from './reel-cards';
import { FoldedResident, ResidentHeader } from './resident-message';
import { StarCard } from './star-card';
import { SwipeRow } from './swipe-row';
import { TopicCard } from './topic-card';

type Available = AvailableRoomMessage;

interface Group {
  readonly key: string;
  readonly at: Date;
  readonly items: RoomMessage[];
}

/** Messages grouped under a day label; a marker has no time and stays in the day before it. */
function dividedByDay(messages: readonly RoomMessage[]): Group[] {
  const groups: Group[] = [];
  for (const message of messages) {
    const at =
      message.status === 'available' || message.status === 'reel_card' ? new Date(message.recordedAt) : undefined;
    const last = groups.at(-1);
    if (at === undefined && last !== undefined) last.items.push(message);
    else if (last !== undefined && at !== undefined && last.key === dayKey(at)) last.items.push(message);
    else groups.push({ key: at === undefined ? 'removed' : dayKey(at), at: at ?? new Date(), items: [message] });
  }
  return groups;
}

const titleOf = (card: ConversationContentProjection): string | undefined =>
  card.status === 'available'
    ? card.metadata.title
    : card.status === 'corrected'
      ? card.current.metadata.title
      : undefined;

/** What the person can do with a message beyond reading it, found from the message and their role. */
export interface MessageActions {
  readonly canStartThread: boolean;
  /** A message with words, not a card or a topic's card, can begin a topic (D-167). */
  readonly canStartTopic: boolean;
  /** Anything with words or a shared card can be challenged, argued against or asked about. */
  readonly canAsk: boolean;
  /** Anyone can mark a message Useful that is not their own; a resident's answer included. */
  readonly canUseful: boolean;
  readonly canModerate: boolean;
  /** Anyone can report a message that is not their own, an AI inhabitant's included (P03). */
  readonly canReport: boolean;
}

/**
 * True for a resident's fixed "the library doesn't cover that yet" line. Challenging it or asking for the other side
 * would only post the same line again, so no ask is offered under it.
 */
export function isGapLine(message: RoomMessage): boolean {
  return (
    message.status === 'available' &&
    message.author.kind !== 'person' &&
    message.body.kind === 'text' &&
    message.body.text === ROOM_NOT_COVERED_LINE
  );
}

export function actionsFor(
  message: RoomMessage,
  role: 'member' | 'moderator',
  ownPersonId: string | undefined,
): MessageActions {
  const isCard = message.status === 'available' && message.body.kind === 'content';
  const mine =
    message.status === 'available' && message.author.kind === 'person' && message.author.personId === ownPersonId;
  const collapsed = message.status === 'available' && message.blockedByYou === true;
  const available = message.status === 'available' && !collapsed;
  return {
    canStartThread: isCard,
    canStartTopic: available && message.body.kind === 'text',
    canAsk: available && message.body.kind !== 'topic' && message.suggestion !== 'conversation' && !isGapLine(message),
    canUseful: available && !mine && message.body.kind !== 'topic',
    canModerate: role === 'moderator' && (message.status === 'removed' || message.status === 'available'),
    canReport: message.status === 'available' && !mine,
  };
}

/** A message that is shown, other than a topic's card, can be replied to and reacted to: a resident's too (never a collapsed one). */
export function canReplyOrReact(message: RoomMessage): boolean {
  return message.status === 'available' && message.blockedByYou !== true && message.body.kind !== 'topic';
}

/** A card for current content shared into the discussion (not an anchored moment). */
function ContentCard({
  card,
  note,
  mine,
  onStartThread,
  reel,
}: {
  readonly card: ConversationContentProjection;
  readonly note: string | undefined;
  readonly mine: boolean;
  readonly onStartThread: (() => void) | undefined;
  /** What the room can do about a Reel of this Scroll, and how an ask stands (v6 5.7); absent for a card no Reel can be made of. */
  readonly reel: ReelOnCard | undefined;
}) {
  const metadata =
    card.status === 'available' ? card.metadata : card.status === 'corrected' ? card.current.metadata : undefined;
  return (
    <View style={[styles.card, mine ? styles.mine : styles.theirs]}>
      {metadata === undefined ? (
        <Text variant="meta" color={content.ink2}>
          No longer available
        </Text>
      ) : (
        <>
          <View style={styles.cardTags}>
            <Tag label={metadata.kind === 'reel' ? 'Reel' : 'Scroll'} />
            {card.status === 'corrected' ? <Tag variant="corrected" label="Updated" /> : null}
          </View>
          <Text variant="ui" numberOfLines={2}>
            {metadata.title}
          </Text>
        </>
      )}
      {note === undefined ? null : <Text variant="bodyS">{note}</Text>}
      {onStartThread === undefined || metadata === undefined ? null : (
        <Button label="Start a thread" size="sm" onPress={onStartThread} testID="start-thread" />
      )}
      {reel === undefined ? null : (
        <ReelRequest reel={reel.state} ask={reel.ask} onAsk={reel.onAsk} onOpenReel={reel.onOpenReel} />
      )}
    </View>
  );
}

/** The Reel part of a Scroll card as the card needs it: the server's state, the ask this screen made for it, and what pressing does. */
interface ReelOnCard {
  readonly state: RoomReelState;
  readonly ask: ReelAsk | undefined;
  readonly onAsk: (() => void) | undefined;
  readonly onOpenReel: ((assetId: string) => void) | undefined;
}

function Bubble({
  message,
  mine,
  partOf,
  actions,
  topics,
  onOpenSnippet,
  onStartThread,
  onOpenTopic,
  ownPersonId,
  quote,
  onJump,
  onActions,
  reel,
}: {
  readonly message: Available;
  readonly mine: boolean;
  readonly partOf: (assetId: string) => string | undefined;
  readonly actions: MessageActions;
  readonly topics: ReadonlyMap<string, RoomDiscussionSummary>;
  readonly onOpenSnippet: (messageId: string) => void;
  readonly onStartThread: (messageId: string) => void;
  readonly onOpenTopic: (discussionId: string) => void;
  readonly ownPersonId: string | undefined;
  /** What this message answers, when it is a reply. */
  readonly quote: RoomQuoteView | undefined;
  readonly onJump: (sequence: number) => void;
  readonly onActions: () => void;
  readonly reel: ReelOnCard | undefined;
}) {
  const align = mine ? styles.mine : styles.theirs;
  const { body } = message;
  // A reply quotes its original inside the bubble, as Talk's does; a press-and-hold on the quote opens the message's menu.
  const quoted =
    quote === undefined ? null : (
      <QuoteStrip
        onOwnBubble={mine}
        author={quote.author}
        preview={quote.preview}
        onJump={quote.author === undefined ? undefined : () => onJump(quote.sequence)}
        onLongPress={onActions}
      />
    );
  const words = (text: string) => mentionedWords(text, message.mentions, { onOwnBubble: mine, ownPersonId });
  if (body.kind === 'topic')
    return (
      <View style={align}>
        <TopicCard topic={body.topic} figures={topics.get(body.topic.discussionId)} onOpen={onOpenTopic} />
      </View>
    );
  if (body.kind === 'snippet') {
    const target = body.snippet.content.target;
    return (
      <View style={[styles.snippet, align]}>
        {body.note === undefined ? null : (
          <View style={[styles.bubble, mine ? styles.mineBubble : styles.theirBubble]}>
            <Text variant="bodyS" color={mine ? content.onAccent : content.ink} selectable>
              {body.note}
            </Text>
          </View>
        )}
        <SnippetCard
          snippet={body.snippet}
          partLabel={partOf(target.assetId)}
          onOpen={() => onOpenSnippet(message.messageId)}
        />
      </View>
    );
  }
  if (body.kind === 'content')
    return (
      <ContentCard
        card={body.content}
        note={body.note}
        mine={mine}
        onStartThread={actions.canStartThread ? () => onStartThread(message.messageId) : undefined}
        reel={reel}
      />
    );
  // An AI contribution is an ordinary message in the conversation (R3 C1): its resident's colour as a thick edge. It is
  // labelled above, in words and for a screen reader, so the edge is never what says it is an AI.
  if (message.author.kind === 'ai')
    return (
      <View
        style={[
          styles.bubble,
          styles.aiBubble,
          // A line that asks the reader in is tinted like any message that names them; the edge stays the resident's own.
          message.mentionsYou === true ? styles.toMeBubble : null,
          { borderLeftColor: residentColourOf(message.author.colour) },
          align,
        ]}
        testID="ai-message"
      >
        {quoted}
        <Text variant="bodyS" selectable>
          {words(body.text)}
        </Text>
      </View>
    );
  return (
    <View
      style={[
        styles.bubble,
        mine ? styles.mineBubble : styles.theirBubble,
        message.mentionsYou === true ? styles.toMeBubble : null,
        align,
      ]}
      testID={message.mentionsYou === true ? `bubble-tome-${String(message.sequence)}` : undefined}
    >
      {quoted}
      <Text variant="bodyS" color={mine ? content.onAccent : content.ink} selectable>
        {words(body.text)}
      </Text>
    </View>
  );
}

/**
 * One message and its ⋯ (R02). The ⋯ is not drawn until the pointer is over the message or the control
 * itself has focus, and a long press anywhere on the message opens the same sheet, so a quiet discussion
 * is not a column of buttons. It stays in the page, and keeps its touch, so keyboards, VoiceOver and
 * TalkBack reach it (a pointer over the message reveals it before it can be clicked). Focus is the
 * control's own: a Pressable around it would not hear a child's focus on the web.
 */
function MessageLine({
  sequence,
  children,
  hasActions,
  onActions,
}: {
  readonly sequence: number;
  readonly children: ReactNode;
  readonly hasActions: boolean;
  readonly onActions: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const revealed = hovered || focused;
  return (
    <Pressable
      accessible={false}
      focusable={false}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onLongPress={hasActions ? onActions : undefined}
      style={styles.line}
      testID={`message-${String(sequence)}`}
    >
      <View style={styles.lineBody}>{children}</View>
      {hasActions ? (
        <View style={revealed ? null : styles.hidden} testID={`message-options-${String(sequence)}`}>
          <IconButton
            icon="more"
            label="Message options"
            onPress={onActions}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
          />
        </View>
      ) : null}
    </Pressable>
  );
}

function Marker({ words, mine }: { readonly words: string; readonly mine: boolean }) {
  return (
    <View style={[styles.bubble, styles.removed, mine ? styles.mine : styles.theirs]}>
      <Text variant="meta" color={content.ink2}>
        {words}
      </Text>
    </View>
  );
}

function OutgoingBubble({
  entry,
  onRetry,
  onDismiss,
}: {
  readonly entry: OutgoingRoomMessage;
  readonly onRetry: () => void;
  readonly onDismiss: () => void;
}) {
  const quiet = useQuietButton();
  const failed = entry.status === 'unconfirmed' || entry.status === 'not_sent';
  const words =
    entry.body.kind === 'text'
      ? entry.body.text
      : entry.body.kind === 'content'
        ? 'Sharing…'
        : entry.body.anchor.kind === 'reel_range'
          ? 'Sharing a moment…'
          : entry.body.anchor.kind === 'scroll_passage'
            ? 'Sharing a passage…'
            : 'Sharing a part of a Scroll…';
  return (
    <View style={styles.mine} testID="outgoing-message">
      <View style={[styles.bubble, failed ? styles.failedBubble : styles.mineBubble]}>
        <Text variant="bodyS" color={failed ? content.ink : content.onAccent} selectable>
          {words}
        </Text>
      </View>
      {failed ? (
        <View style={styles.failure} accessibilityLiveRegion="polite">
          <Text variant="metaS" color={status.danger.foreground}>
            {entry.status === 'unconfirmed' ? 'Not confirmed' : 'Not sent'}
          </Text>
          <Button label="Retry" size="sm" icon="retry" onPress={onRetry} />
          {entry.status === 'not_sent' ? (
            <Button label="Dismiss" size="sm" variant={quiet} onPress={onDismiss} />
          ) : null}
        </View>
      ) : (
        <Text variant="monoXs" color={content.ink2}>
          {entry.status === 'sending' ? 'Sending…' : 'Sent'}
        </Text>
      )}
    </View>
  );
}

export interface RoomMessagesProps {
  readonly state: RoomDiscussionState;
  readonly controller: RoomDiscussionController;
  readonly role: 'member' | 'moderator';
  /** The caller's own public person ID: their messages sit on the right. */
  readonly ownPersonId: string | undefined;
  readonly episodes: readonly ThreadEpisode[];
  readonly series: boolean;
  readonly scrollRef: RefObject<ScrollViewInstance | null>;
  readonly onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  readonly onOpenSnippet: (messageId: string) => void;
  readonly onStartThread: (messageId: string) => void;
  /** Opens the message's actions (moderator tools, starting a thread). */
  readonly onActions: (message: RoomMessage) => void;
  /** The room's own figures for its topics, read with the room: what a topic card says about its topic. */
  readonly topics?: ReadonlyMap<string, RoomDiscussionSummary>;
  readonly onOpenTopic?: (discussionId: string) => void;
  /** A resident can be asked now (the room is open and none is busy or resting). */
  readonly canAsk?: boolean;
  /** Challenges a resident's message or asks for the other side of it. */
  readonly onAskAbout?: (kind: PointedAsk, messageId: string) => void;
  /**
   * Waits a reply to this message (a swipe right, or Reply in its menu). Absent when the room cannot be posted in: the
   * rows then do not slide.
   */
  readonly onReply?: ((message: Available) => void) | undefined;
  /** Puts the reader's reaction on a message, or takes it back (`present` is the wanted state). Absent when the room cannot be posted in. */
  readonly onReact?: ((message: Available, kind: MessageReactionKind, present: boolean) => void) | undefined;
  /** Asks for a Reel of the Scroll a message shows. Absent when the room cannot be posted in: no button is drawn. */
  readonly onRequestReel?: ((messageId: string) => void) | undefined;
  /** The ask for a Reel this screen last made: in flight, or what it came to. */
  readonly reelAsk?: ReelAsk | undefined;
  /** Opens a made Reel in the Reel player. */
  readonly onOpenReel?: ((assetId: string) => void) | undefined;
  /** What stands above the first message: where a topic began. */
  readonly header?: ReactNode;
  /** What stands after the newest message, where the conversation ends: the quiet room's offer (R3 F). */
  readonly footer?: ReactNode;
}

const NO_TOPICS: ReadonlyMap<string, RoomDiscussionSummary> = new Map();
const noop = () => undefined;

/**
 * The discussion's messages by day. A person's name sits above each other person's bubble; an AI
 * inhabitant's label sits above its bubble, and the bubble is an ordinary one with its resident's colour as an edge; a removed
 * message and a deleted account's message are markers that keep their place.
 */
export function RoomMessages({
  state,
  controller,
  role,
  ownPersonId,
  episodes,
  series,
  scrollRef,
  onScroll,
  onOpenSnippet,
  onStartThread,
  onActions,
  topics = NO_TOPICS,
  onOpenTopic = noop,
  canAsk = false,
  onAskAbout = noop,
  onReply,
  onReact,
  onRequestReel,
  reelAsk,
  onOpenReel,
  header,
  footer,
}: RoomMessagesProps) {
  const now = new Date();
  // On a room's ground (General) the list takes the kit's ground and the words that sit straight on it its ink; cards keep their own.
  const ink = useGroundInk(content.ink2);
  const quiet = useQuietButton();
  const ground = useGroundColour(content.paper2);
  const { reducedMotion } = useDisplay();
  const jumper = useMessageJump(scrollRef, reducedMotion);
  // The pill whose "who reacted" list is open, by message and kind; the list reads the message as it is now.
  const [who, setWho] = useState<{ readonly messageId: string; readonly kind: MessageReactionKind }>();
  const whoMessage =
    who === undefined ? undefined : state.messages.find((message) => message.messageId === who.messageId);
  const whoReaction =
    whoMessage?.status === 'available'
      ? whoMessage.reactions?.find((reaction) => reaction.kind === who?.kind)
      : undefined;
  const jumpTo = (sequence: number) =>
    void jumper.jump(sequence, {
      hasOlder: () => controller.getState().hasOlder,
      loadOlder: () => controller.loadOlder(),
    });
  const partOf = (assetId: string) => {
    const part = series ? episodes.find((episode) => episode.assetId === assetId)?.part : undefined;
    return part === undefined ? undefined : `Part ${String(part)}`;
  };
  const mineOf = (message: RoomMessage) =>
    message.status === 'available' && message.author.kind === 'person' && message.author.personId === ownPersonId;
  // A moderator who blocked an author still has to moderate them: their words arrive collapsed, and stay so
  // until the moderator asks to see them (on this screen only; nothing is remembered).
  const [shown, setShown] = useState<ReadonlySet<string>>(() => new Set());
  const toggleShown = (messageId: string) =>
    setShown((current) => {
      const next = new Set(current);
      if (!next.delete(messageId)) next.add(messageId);
      return next;
    });
  const collapsedOf = (message: RoomMessage) =>
    message.status === 'available' && message.blockedByYou === true && !shown.has(message.messageId);
  // A Quieter reader sees a resident's unprompted message as one line until they ask for the words.
  const foldedOf = (message: RoomMessage) =>
    message.status === 'available' && message.folded === true && !shown.has(message.messageId);
  return (
    <ScrollView
      ref={scrollRef}
      style={[styles.list, { backgroundColor: ground }]}
      contentContainerStyle={styles.listContent}
      onScroll={onScroll}
      scrollEventThrottle={100}
      testID="room-messages"
    >
      {header}
      {state.hasOlder ? (
        <Button
          label="Earlier messages"
          size="sm"
          variant={quiet}
          busy={state.loadingOlder}
          busyLabel="Loading"
          onPress={() => void controller.loadOlder()}
        />
      ) : null}
      {state.messages.length === 0 && state.outgoing.length === 0 ? (
        <View style={styles.quiet}>
          <Text variant="ui" align="center">
            It’s quiet here right now
          </Text>
          <Text variant="meta" color={content.ink2} align="center">
            Say something, or ask an AI inhabitant. They answer when asked, and may join in when a question goes
            unanswered.
          </Text>
        </View>
      ) : null}
      <View role="list" accessibilityLabel="Messages in this discussion" style={styles.messages}>
        {dividedByDay(state.messages).map((group) => (
          <View key={group.key + String(group.items[0]?.sequence)} style={styles.messages}>
            <Text variant="metaS" color={ink} align="center">
              {dayLabel(group.at, now)}
            </Text>
            {group.items.map((message) => {
              // A resident spoke on its own and this reader's AI level is Off: nothing is drawn, not even a marker.
              if (message.status === 'muted') return null;
              const actions = actionsFor(message, role, ownPersonId);
              const mine = mineOf(message);
              const folded = foldedOf(message);
              const quietWords = sceneQuietWords(state.messages, state.messages.indexOf(message));
              return (
                <View
                  key={message.sequence}
                  ref={jumper.register(message.sequence)}
                  role="listitem"
                  style={[
                    styles.item,
                    jumper.lit === message.sequence
                      ? jumper.flash === 'fill'
                        ? styles.litFill
                        : styles.litOutline
                      : null,
                  ]}
                >
                  {quietWords === undefined ? null : (
                    <Text
                      variant="monoXs"
                      color={ink}
                      align="center"
                      testID={`scene-quiet-${String(message.sequence)}`}
                    >
                      {quietWords}
                    </Text>
                  )}
                  {message.status === 'available' && folded && message.author.kind !== 'person' ? (
                    <FoldedResident
                      name={feedAuthorName(message.author)}
                      onShow={() => toggleShown(message.messageId)}
                    />
                  ) : message.status === 'available' && !collapsedOf(message) ? (
                    message.author.kind !== 'person' ? (
                      <ResidentHeader
                        name={feedAuthorName(message.author)}
                        label={message.author.label}
                        suggestion={message.suggestion}
                        trigger={message.trigger}
                        asksIn={asksAPersonIn(message)}
                        ask={message.ask}
                        ownPersonId={ownPersonId}
                        kit={state.view?.room.identity?.kit}
                        resident={message.author}
                      />
                    ) : mine ? null : (
                      <View style={styles.nameLine}>
                        <Text variant="metaS" color={ink}>
                          {message.author.displayName}
                        </Text>
                      </View>
                    )
                  ) : null}
                  {message.status === 'available' &&
                  !folded &&
                  !collapsedOf(message) &&
                  message.mentionsYou === true ? (
                    <Tag variant="part" label="Mentions you" />
                  ) : null}
                  {folded ? null : (
                    <RowSwipe
                      message={message}
                      onReply={canReplyOrReact(message) && !collapsedOf(message) ? onReply : undefined}
                    >
                      <MessageLine
                        sequence={message.sequence}
                        hasActions={
                          actions.canStartThread ||
                          actions.canStartTopic ||
                          actions.canAsk ||
                          actions.canUseful ||
                          actions.canModerate ||
                          actions.canReport ||
                          canReplyOrReact(message)
                        }
                        onActions={() => onActions(message)}
                      >
                        {message.status === 'available' && collapsedOf(message) ? (
                          <View style={styles.collapsed} testID="blocked-collapsed">
                            <Marker words="A message from someone you blocked" mine={false} />
                            <Button
                              label="Show for moderation"
                              size="sm"
                              variant={quiet}
                              onPress={() => toggleShown(message.messageId)}
                              testID={`show-blocked-${message.messageId}`}
                            />
                          </View>
                        ) : message.status === 'available' ? (
                          <>
                            <Bubble
                              message={message}
                              mine={mine}
                              partOf={partOf}
                              actions={actions}
                              topics={topics}
                              onOpenSnippet={onOpenSnippet}
                              onStartThread={onStartThread}
                              onOpenTopic={onOpenTopic}
                              ownPersonId={ownPersonId}
                              quote={
                                message.replyTo === undefined
                                  ? undefined
                                  : roomQuoteView(message.replyTo, state.messages, ownPersonId)
                              }
                              onJump={jumpTo}
                              onActions={() => onActions(message)}
                              reel={
                                message.reel === undefined
                                  ? undefined
                                  : {
                                      state: message.reel,
                                      ask: reelAsk?.messageId === message.messageId ? reelAsk : undefined,
                                      onAsk:
                                        onRequestReel === undefined
                                          ? undefined
                                          : () => onRequestReel(message.messageId),
                                      onOpenReel,
                                    }
                              }
                            />
                            {message.reactions === undefined ? null : (
                              <View
                                style={[styles.pills, mine ? styles.mine : styles.theirs]}
                                testID={`reactions-${String(message.sequence)}`}
                              >
                                {message.reactions.map((reaction) => (
                                  <ReactionPill
                                    key={reaction.kind}
                                    kind={reaction.kind}
                                    count={reaction.people.length}
                                    mine={reaction.mine}
                                    hint={
                                      onReact === undefined
                                        ? 'Reactions are off for now'
                                        : 'Adds or takes back your reaction. Press and hold to see who'
                                    }
                                    onPress={() =>
                                      onReact?.(message, reaction.kind, !heldReactions(message).has(reaction.kind))
                                    }
                                    onLongPress={
                                      onReact === undefined
                                        ? undefined
                                        : () => setWho({ messageId: message.messageId, kind: reaction.kind })
                                    }
                                  />
                                ))}
                              </View>
                            )}
                            {message.usefulByYou === true ? (
                              <Text variant="metaS" color={ink} testID={`useful-${message.messageId}`}>
                                You marked this useful
                              </Text>
                            ) : null}
                            {message.star === undefined ? null : <StarCard star={message.star} />}
                            {message.blockedByYou === true ? (
                              <View style={styles.revealed}>
                                <Text variant="metaS" color={ink}>
                                  You blocked this person. Shown for moderation.
                                </Text>
                                <Button
                                  label="Hide again"
                                  size="sm"
                                  variant={quiet}
                                  onPress={() => toggleShown(message.messageId)}
                                />
                              </View>
                            ) : null}
                          </>
                        ) : message.status === 'reel_card' ? (
                          <PostedReelCard card={message.card} askedBy={message.askedBy} onOpenReel={onOpenReel} />
                        ) : message.status === 'removed' ? (
                          <Marker words="Message removed by the moderator" mine={false} />
                        ) : message.status === 'blocked' ? (
                          <Marker words="A message from someone you blocked" mine={false} />
                        ) : (
                          <Marker words="Message removed" mine={false} />
                        )}
                      </MessageLine>
                    </RowSwipe>
                  )}
                  {message.status === 'available' &&
                  message.author.kind !== 'person' &&
                  message.suggestion !== 'conversation' &&
                  !folded &&
                  !isGapLine(message) ? (
                    <View style={styles.askRow} testID={`ai-actions-${message.messageId}`}>
                      <Button
                        label="Challenge"
                        size="sm"
                        disabled={!canAsk}
                        onPress={() => onAskAbout('challenge', message.messageId)}
                        testID={`challenge-${message.messageId}`}
                      />
                      <Button
                        label="Other side"
                        size="sm"
                        disabled={!canAsk}
                        onPress={() => onAskAbout('other_side', message.messageId)}
                        testID={`other-side-${message.messageId}`}
                      />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        ))}
        {state.outgoing.map((entry) => (
          <View key={entry.commandId} role="listitem">
            <OutgoingBubble
              entry={entry}
              onRetry={() => void controller.retry(entry.commandId)}
              onDismiss={() => controller.dismiss(entry.commandId)}
            />
          </View>
        ))}
      </View>
      {residentsWaiting(state.messages) && state.outgoing.length === 0 ? (
        <Text variant="monoXs" color={ink} align="center" testID="residents-wait">
          {RESIDENTS_WAIT_LINE}
        </Text>
      ) : null}
      {footer}
      <ReactorSheet
        kind={whoReaction === undefined ? undefined : who?.kind}
        people={whoReaction?.people ?? []}
        ownPersonId={ownPersonId}
        mine={whoReaction?.mine === true}
        onToggle={() => {
          if (whoMessage?.status === 'available' && who !== undefined)
            onReact?.(whoMessage, who.kind, whoReaction?.mine !== true);
        }}
        onClose={() => setWho(undefined)}
      />
    </ScrollView>
  );
}

/** A message that is shown slides to reply when it can be replied to; a marker is drawn as it is. */
function RowSwipe({
  message,
  onReply,
  children,
}: {
  readonly message: RoomMessage;
  readonly onReply: ((message: Available) => void) | undefined;
  readonly children: ReactNode;
}) {
  if (message.status !== 'available') return <>{children}</>;
  return (
    <SwipeRow
      enabled={onReply !== undefined}
      onReply={() => onReply?.(message)}
      testID={`swipe-${String(message.sequence)}`}
    >
      {children}
    </SwipeRow>
  );
}

/** The words a screen reader gets for a content card, used by the options sheet. */
export function cardWords(message: RoomMessage): string | undefined {
  if (message.status !== 'available') return undefined;
  if (message.body.kind === 'content') return titleOf(message.body.content);
  if (message.body.kind === 'snippet') return titleOf(message.body.snippet.content);
  return undefined;
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  listContent: {
    padding: layout.gutter,
    gap: spacing[3],
    flexGrow: 1,
    justifyContent: 'flex-end',
    width: '100%',
    maxWidth: layout.measureDesktop,
    alignSelf: 'center',
  },
  messages: { gap: spacing[3] },
  nameLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing[2] },
  quiet: {
    gap: spacing[1],
    padding: spacing[4],
    alignItems: 'center',
    borderRadius: radius.lg,
    backgroundColor: content.paper,
    borderWidth: borderWidth.light,
    borderColor: content.rule,
  },
  item: { gap: spacing[1] },
  /** The original a quote jumped to lights up for a moment; under reduced motion a steady outline stays instead. */
  litFill: { backgroundColor: content.highlight },
  litOutline: { borderWidth: borderWidth.regular, borderColor: content.accent },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[1] },
  askRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing[1] },
  lineBody: { flex: 1 },
  hidden: { opacity: 0 },
  collapsed: { gap: spacing[1], alignItems: 'flex-start' },
  revealed: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing[2] },
  bubble: {
    maxWidth: '82%',
    gap: spacing[2],
    borderRadius: radius.panel,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
  },
  snippet: { gap: spacing[2], maxWidth: '100%' },
  card: {
    gap: spacing[2],
    maxWidth: '82%',
    padding: spacing[3],
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    borderRadius: radius.card,
    backgroundColor: content.paper,
  },
  cardTags: { flexDirection: 'row', gap: spacing[2] },
  mine: { alignSelf: 'flex-end', alignItems: 'flex-end', gap: spacing[1] },
  theirs: { alignSelf: 'flex-start' },
  mineBubble: { backgroundColor: content.accent },
  theirBubble: { backgroundColor: content.paper, borderWidth: borderWidth.regular, borderColor: content.ink },
  /** A message that names the reader: the highlight tint with a yellow ring (V6 P05's `.tome`). */
  toMeBubble: { backgroundColor: content.highlight, borderWidth: 2.5, borderColor: content.continue },
  /** An AI inhabitant's words: a plain bubble with a thick left edge, in the colour of the resident's cast row. */
  aiBubble: {
    backgroundColor: content.paper,
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    borderLeftWidth: 5,
    borderLeftColor: content.ink,
  },
  failedBubble: { backgroundColor: content.paper, borderWidth: borderWidth.regular, borderColor: status.danger.edge },
  removed: {
    backgroundColor: content.paper2,
    borderWidth: borderWidth.light,
    borderColor: content.muted,
    borderStyle: 'dashed',
  },
  failure: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
  },
});
