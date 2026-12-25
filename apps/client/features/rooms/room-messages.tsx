import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  asksAPersonIn,
  capsuleLabel,
  endsRun,
  groupByDay,
  RESIDENTS_WAIT_LINE,
  residentsWaiting,
  roomAnsweredView,
  sceneQuietWords,
  type AvailableRoomMessage,
  type InhabitantStatus,
  type OutgoingMessage,
  type OutgoingRoomMessage,
  type PointedAsk,
  type ReelAsk,
  type RoomDiscussionController,
  type RoomDiscussionState,
  type RunStep,
} from '@knowscroll/client-core';
import type { MessageReactionKind, RoomDiscussionSummary, RoomMessage, ThreadEpisode } from '@knowscroll/contracts';
import { radius, spacing } from '@knowscroll/design-tokens';
import {
  DateCapsule,
  EmojiWords,
  ScreenReaderOnly,
  TalkBubble,
  TalkButton,
  Text,
  useDisplay,
  useTalkTheme,
} from '@knowscroll/ui';
import { hasMouse, type ChatMessageBody } from '../conversations/chat-message';
import { Arriving, ChatScroll, newestKey, OutgoingList, useArrivals } from '../conversations/chat-scroll';
import { RemovedMessage, RunTime } from '../conversations/message-views';
import { useChatSides } from '../conversations/use-chat-sides';
import type { FollowEnd } from '../conversations/use-follow-end';
import { useMessageJump } from '../conversations/use-message-jump';
import { SnippetCard } from '../threads/snippet-card';
import { mentionedWords, spokenWords } from './mention-words';
import { PostedReelCard } from './reel-cards';
import { FoldedResident, ResidentHeader } from './resident-message';
import { RoomChatMessage } from './room-message';
import { actionsFor, isGapLine } from './room-message-actions';
import { roomMessageRows } from './room-message-rows';
import { SharedCard } from './shared-card';
import { StarCard } from './star-card';
import { TopicCard } from './topic-card';

const timeOf = (message: RoomMessage): Date | undefined =>
  message.status === 'available' || message.status === 'reel_card' ? new Date(message.recordedAt) : undefined;

/**
 * A message as the grouping into runs sees it. Only a person's go together under one name: a resident's each have their own
 * head, so a reader never meets one without its label.
 */
function stepOf(message: RoomMessage | undefined): RunStep | undefined {
  if (message?.status !== 'available' && message?.status !== 'reel_card') return undefined;
  const { messageId } = message;
  return {
    authorId: message.status === 'available' && message.author.kind === 'person' ? message.author.personId : messageId,
    at: new Date(message.recordedAt),
  };
}

/** What a message that is on its way says: its words, or what is being shared. */
function outgoingAsMessage({ body, ...entry }: OutgoingRoomMessage): OutgoingMessage {
  const words =
    body.kind === 'text'
      ? body.text
      : body.kind === 'content'
        ? 'Sharing…'
        : body.anchor.kind === 'reel_range'
          ? 'Sharing a moment…'
          : body.anchor.kind === 'scroll_passage'
            ? 'Sharing a passage…'
            : 'Sharing a part of a Scroll…';
  return { ...entry, body: { kind: 'text', text: words } };
}

export interface RoomMessagesProps {
  readonly state: RoomDiscussionState;
  readonly controller: RoomDiscussionController;
  /** The caller's own public person ID: their messages sit on the right. */
  readonly ownPersonId: string | undefined;
  readonly episodes: readonly ThreadEpisode[];
  readonly series: boolean;
  readonly end: FollowEnd;
  /** The residents of the room, and whether each can be asked now. */
  readonly residents: readonly InhabitantStatus[];
  /** False in a room that is closed: it can still be read, and nothing that writes into it is offered. */
  readonly canPost: boolean;
  /** The room's own figures for its topics, read with the room: what a topic card says about its topic. */
  readonly topics: ReadonlyMap<string, RoomDiscussionSummary>;
  readonly onOpenSnippet: (messageId: string) => void;
  readonly onOpenTopic: (discussionId: string) => void;
  /** Opens a made Reel in the Reel player. */
  readonly onOpenReel: (assetId: string) => void;
  readonly onStartThread: (messageId: string) => void;
  readonly onStartTopic: (message: RoomMessage) => void;
  /** Challenges a message, asks for the other side of it, or asks a resident about it. */
  readonly onAsk: (kind: PointedAsk, messageId: string) => void;
  readonly onUseful: (messageId: string, useful: boolean) => void;
  readonly onReply: (message: AvailableRoomMessage) => void;
  /** Puts the reader's reaction on a message, or takes it back (`present` is the wanted state). */
  readonly onReact: (message: AvailableRoomMessage, kind: MessageReactionKind, present: boolean) => void;
  /** Reports another person's message, or a resident's. */
  readonly onReport: (message: AvailableRoomMessage) => void;
  /** Asks for a Reel of the Scroll a message shows. */
  readonly onRequestReel: (messageId: string) => void;
  /** The ask for a Reel this screen last made: in flight, or what it came to. */
  readonly reelAsk?: ReelAsk | undefined;
  /** What stands above the first message: where a topic began. */
  readonly header?: ReactNode;
}

/**
 * A room's messages by day, the same as Talk's (D-513): a capsule for every day, bubbles in runs with the time under the last
 * of each, a person's name in their colour, and the whole menu. A resident's have an edge in its colour and, above each one,
 * its name with the AI label. A removed message, a blocked person's and a deleted account's are markers that keep their place.
 * A message that names the reader stands on a yellow band.
 */
export function RoomMessages(props: RoomMessagesProps) {
  const { state, controller, ownPersonId, end, residents, canPost, onAsk } = props;
  const theme = useTalkTheme();
  const { reducedMotion, breakpoint } = useDisplay();
  const side = useChatSides().messages.paddingHorizontal;
  const jumper = useMessageJump(end.ref, reducedMotion);
  const outgoing = state.outgoing.map(outgoingAsMessage);
  const { isNew, isNewlySent } = useArrivals(state.messages, outgoing);
  const now = new Date();
  const jump = (sequence: number) =>
    void jumper.jump(sequence, {
      hasOlder: () => controller.getState().hasOlder,
      loadOlder: () => controller.loadOlder(),
    });
  // The messages the reader asked to see in full, a Quieter reader's folded ones (on this screen only; nothing is remembered).
  const [shown, setShown] = useState<ReadonlySet<string>>(() => new Set());
  const skeptic = residents.find(({ role }) => role === 'skeptic');
  const canChallenge = canPost && skeptic?.ask === 'available';
  // A resident spoke on its own and this reader's AI level is Off: nothing is drawn, not even a marker.
  const messages = state.messages.filter(({ status }) => status !== 'muted');
  return (
    <ChatScroll
      end={end}
      newest={newestKey(messages, outgoing)}
      older={{ more: state.hasOlder, loading: state.loadingOlder, load: () => void controller.loadOlder() }}
      offline={false}
      first={props.header}
      testID="room-messages"
    >
      {messages.length === 0 && outgoing.length === 0 ? (
        <View style={styles.quiet}>
          <Text variant="ui" color={theme.text} align="center">
            It’s quiet here right now
          </Text>
          <Text variant="meta" color={theme.textQuiet} align="center">
            Say something, or ask an AI inhabitant. They answer when asked, and may join in when a question goes
            unanswered.
          </Text>
        </View>
      ) : null}
      {groupByDay(messages, timeOf).map((group) => (
        <View key={group.key}>
          <DateCapsule label={capsuleLabel(group.at, now)} />
          <View role="list" accessibilityLabel={`Messages in this discussion, ${capsuleLabel(group.at, now)}`}>
            {group.items.map((message, index) => {
              const step = stepOf(message);
              const quietWords = sceneQuietWords(state.messages, state.messages.indexOf(message));
              const folded = message.status === 'available' && message.folded === true && !shown.has(message.messageId);
              const mine =
                message.status === 'available' &&
                message.author.kind === 'person' &&
                message.author.personId === ownPersonId;
              const before = stepOf(group.items[index - 1]);
              const time =
                !folded && step !== undefined && endsRun(step, stepOf(group.items[index + 1])) ? (
                  <RunTime at={step.at} mine={mine} />
                ) : null;
              return (
                <View
                  key={message.sequence}
                  ref={jumper.register(message.sequence)}
                  collapsable={false}
                  role="listitem"
                  style={styles.item}
                >
                  {quietWords === undefined ? null : (
                    <Text
                      variant="monoXs"
                      color={theme.textQuiet}
                      align="center"
                      style={styles.line}
                      testID={`scene-quiet-${String(message.sequence)}`}
                    >
                      {quietWords}
                    </Text>
                  )}
                  {message.status === 'removed' ? (
                    <RemovedMessage words="Message removed by the team" />
                  ) : message.status === 'blocked' ? (
                    <RemovedMessage words="A message from someone you blocked" />
                  ) : message.status === 'unavailable' || message.status === 'muted' ? (
                    <RemovedMessage />
                  ) : message.status === 'reel_card' ? (
                    <Arriving when={isNew(message.sequence)}>
                      <PostedReelCard card={message.card} askedBy={message.askedBy} onOpenReel={props.onOpenReel} />
                      {time}
                    </Arriving>
                  ) : folded && message.author.kind !== 'person' ? (
                    <FoldedResident
                      name={message.author.name}
                      onShow={() => setShown((now) => new Set(now).add(message.messageId))}
                    />
                  ) : (
                    <Arriving when={!mine && isNew(message.sequence)}>
                      <Band side={side} rounded={breakpoint === 'desktop'} show={message.mentionsYou === true}>
                        {message.author.kind !== 'person' ? (
                          <ResidentHeader
                            author={message.author}
                            suggestion={message.suggestion}
                            trigger={message.trigger}
                            asksIn={asksAPersonIn(message)}
                            ask={message.ask}
                            ownPersonId={ownPersonId}
                          />
                        ) : mine || (before !== undefined && step !== undefined && !endsRun(before, step)) ? null : (
                          <View style={styles.who}>
                            <Text variant="metaS" color={theme.nameOf(message.author.personId)}>
                              {message.author.displayName}
                            </Text>
                          </View>
                        )}
                        <RoomChatMessage
                          message={message}
                          all={state.messages}
                          mine={mine}
                          ownPersonId={ownPersonId}
                          lit={jumper.lit === message.sequence}
                          body={bodyOf(message, mine, props, theme)}
                          rows={roomMessageRows(message, props)}
                          onReply={canPost ? props.onReply : undefined}
                          onReact={canPost ? props.onReact : undefined}
                          onReport={actionsFor(message, ownPersonId).canReport ? props.onReport : undefined}
                          onJump={jump}
                        />
                        {time}
                      </Band>
                      {message.usefulByYou === true ? (
                        <Text
                          variant="metaS"
                          color={theme.textQuiet}
                          style={styles.under}
                          testID={`useful-${message.messageId}`}
                        >
                          You marked this useful
                        </Text>
                      ) : null}
                      {message.star === undefined ? null : <StarCard star={message.star} />}
                      {message.author.kind === 'person' ||
                      message.suggestion === 'conversation' ||
                      isGapLine(message) ? null : (
                        <View style={styles.asks} testID={`ai-actions-${message.messageId}`}>
                          <TalkButton
                            label="Challenge"
                            small
                            disabled={!canChallenge}
                            onPress={() => onAsk('challenge', message.messageId)}
                            testID={`challenge-${message.messageId}`}
                          />
                          <TalkButton
                            label="Other side"
                            small
                            disabled={!canChallenge}
                            onPress={() => onAsk('other_side', message.messageId)}
                            testID={`other-side-${message.messageId}`}
                          />
                        </View>
                      )}
                    </Arriving>
                  )}
                </View>
              );
            })}
          </View>
        </View>
      ))}
      <OutgoingList
        entries={outgoing}
        answered={(messageId) => roomAnsweredView(messageId, state.messages, ownPersonId)}
        isNewlySent={isNewlySent}
        onRetry={(commandId) => void controller.retry(commandId)}
        onDismiss={controller.dismiss}
        onSendWithoutQuote={(commandId) => void controller.sendWithoutQuote(commandId)}
      />
      {residentsWaiting(state.messages) && state.outgoing.length === 0 ? (
        <Text variant="monoXs" color={theme.textQuiet} align="center" style={styles.line} testID="residents-wait">
          {RESIDENTS_WAIT_LINE}
        </Text>
      ) : null}
    </ChatScroll>
  );
}

/** Behind a message that names the reader: soft yellow over the whole width of the chat, and the words for a screen reader. */
function Band({
  show,
  side,
  rounded,
  children,
}: {
  readonly show: boolean;
  /** How far the chat's edge is from its messages. */
  readonly side: number;
  /** The chat doesn't reach the edges of the window. */
  readonly rounded: boolean;
  readonly children: ReactNode;
}) {
  const theme = useTalkTheme();
  if (!show) return <View>{children}</View>;
  return (
    <View
      style={[
        styles.band,
        { backgroundColor: theme.mentionBand, marginHorizontal: -side, paddingHorizontal: side },
        rounded ? styles.rounded : null,
      ]}
      testID="mention-band"
    >
      <ScreenReaderOnly>
        <Text variant="meta" color={theme.text}>
          Mentions you
        </Text>
      </ScreenReaderOnly>
      {children}
    </View>
  );
}

/** What a message says: its words with the names in them drawn as chips, or a card. */
function bodyOf(
  message: AvailableRoomMessage,
  mine: boolean,
  props: RoomMessagesProps,
  theme: ReturnType<typeof useTalkTheme>,
): ChatMessageBody {
  const { body, messageId } = message;
  if (body.kind === 'text')
    return {
      kind: 'text',
      text: spokenWords(body.text, message.mentions),
      words: mentionedWords(body.text, message.mentions, { onOwnBubble: mine, ownPersonId: props.ownPersonId }),
    };
  if (body.kind === 'topic')
    return {
      kind: 'card',
      node: (
        <TopicCard topic={body.topic} figures={props.topics.get(body.topic.discussionId)} onOpen={props.onOpenTopic} />
      ),
    };
  if (body.kind === 'content') {
    const { reel } = message;
    return {
      kind: 'card',
      node: (
        <SharedCard
          card={body.content}
          note={body.note}
          onStartThread={props.canPost ? () => props.onStartThread(messageId) : undefined}
          reel={
            reel === undefined
              ? undefined
              : {
                  state: reel,
                  ask: props.reelAsk?.messageId === messageId ? props.reelAsk : undefined,
                  onAsk: props.canPost ? () => props.onRequestReel(messageId) : undefined,
                  onOpenReel: props.onOpenReel,
                }
          }
        />
      ),
    };
  }
  const { assetId } = body.snippet.content.target;
  const part = props.series ? props.episodes.find((episode) => episode.assetId === assetId)?.part : undefined;
  return {
    kind: 'card',
    node: (
      <View style={styles.snippet}>
        {body.note === undefined ? null : (
          <TalkBubble
            mine={mine}
            by={message.author.kind === 'person' ? message.author.personId : undefined}
            tail={false}
          >
            <Text variant="bubble" color={mine ? theme.bubbleOwn.text : theme.bubbleOther.text} selectable={hasMouse()}>
              <EmojiWords variant="bubble">{body.note}</EmojiWords>
            </Text>
          </TalkBubble>
        )}
        <SnippetCard
          snippet={body.snippet}
          partLabel={part === undefined ? undefined : `Part ${String(part)}`}
          onOpen={() => props.onOpenSnippet(messageId)}
        />
      </View>
    ),
  };
}

const styles = StyleSheet.create({
  quiet: { gap: spacing[1], alignItems: 'center', paddingHorizontal: spacing[4] },
  item: { marginTop: spacing[1] },
  line: { marginVertical: spacing[2] },
  who: { marginTop: spacing[2], marginBottom: 3, marginLeft: 2 },
  under: { marginTop: spacing[1], marginLeft: 3 },
  asks: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 6 },
  band: { paddingBottom: spacing[2] },
  rounded: { borderRadius: radius.lg },
  snippet: { gap: spacing[2], maxWidth: '100%' },
});
