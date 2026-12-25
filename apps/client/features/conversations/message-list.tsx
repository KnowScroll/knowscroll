import { StyleSheet, View } from 'react-native';
import {
  answeredView,
  capsuleLabel,
  deliveryWord,
  endsRun,
  firstAfter,
  groupByDay,
  towards,
  type FriendTyping,
  type RunStep,
  type ThreadController,
  type ThreadState,
} from '@knowscroll/client-core';
import type { ConversationMessage, MessageReactionKind } from '@knowscroll/contracts';
import { spacing } from '@knowscroll/design-tokens';
import { DateCapsule, Text, useDisplay, useTalkTheme } from '@knowscroll/ui';
import { useRecordingPaused } from '../../providers/use-recording-paused';
import { useFoundInList } from '../talk-search/use-found-in-list';
import type { OpenFound } from '../talk-search/use-open-found';
import { ChallengeBlock } from './challenge-block';
import { CHAT_HEADER_ROOM } from './chat-header';
import { Arriving, ChatScroll, FriendTypingRow, newestKey, OutgoingList, useArrivals, useOpenAt } from './chat-scroll';
import { AwayDivider, MissingMessages, NewSinceLine, RemovedMessage, RunTime } from './message-views';
import type { ChatMessageBody } from './chat-message';
import { TalkMessage, type AvailableTalkMessage } from './talk-message';
import { rootOfCard, type ThreadRoot } from './thread-roots';
import type { FollowEnd } from './use-follow-end';
import { useFriendTyping } from './use-friend-typing';
import { useMessageJump } from './use-message-jump';
import { WorkCard } from './work-card';

type Available = Extract<ConversationMessage, { status: 'available' }>;

/** A removed message has no time. */
const timeOf = (message: ConversationMessage): Date | undefined =>
  message.status === 'available' ? new Date(message.recordedAt) : undefined;

/** A message as the grouping into runs sees it; a removed message has none and breaks the run. */
const stepOf = (message: ConversationMessage | undefined): RunStep | undefined =>
  message?.status === 'available' ? { authorId: message.author.personId, at: new Date(message.recordedAt) } : undefined;

const isTheirs = (peer: string | undefined) => (message: ConversationMessage) =>
  message.status === 'available' && message.author.personId === peer;

/** The reader's own public person ID, which a direct conversation does not carry: it is the author who is not the peer. */
function ownPersonIdOf(state: ThreadState): string | undefined {
  const peer = state.peer?.personId;
  for (const message of state.messages) {
    if (message.status !== 'available') continue;
    if (message.author.personId !== peer) return message.author.personId;
    for (const reaction of message.reactions ?? [])
      for (const person of reaction.people) if (person.personId !== peer) return person.personId;
  }
  return undefined;
}

export interface MessageListProps {
  readonly state: ThreadState;
  readonly controller: ThreadController;
  readonly name: string;
  /** The signals of friends who are writing, and which conversation this is. */
  readonly typing: FriendTyping;
  readonly conversationId: string;
  readonly end: FollowEnd;
  /** The message that a search opened this chat at, if one did. */
  readonly opening: OpenFound;
  /** Reports another person's message. */
  readonly onReport: (message: Available) => void;
  /** Starts a reply to a message (the chip waits above the message box). */
  readonly onReply: (message: AvailableTalkMessage) => void;
  /** Starts a thread about a shared card with the other person. Absent once the conversation ended. */
  readonly onTogether?: ((root: ThreadRoot) => void) | undefined;
}

/**
 * The messages by day, in the Talk look: a capsule for every day, bubbles in runs with the time under the
 * last of each (and Sent or Seen under the person's own latest), and the ones still being sent. A reply
 * quotes its original and jumps to it; a message can be replied to, reacted to, copied and reported
 * (`TalkMessage`). What arrives while the chat is open pops in (D-504). While the friend writes, dots stand at the end
 * (D-507).
 */
export function MessageList({
  state,
  controller,
  name,
  typing,
  conversationId,
  end,
  opening,
  onReport,
  onReply,
  onTogether,
}: MessageListProps) {
  const theme = useTalkTheme();
  const recordingPaused = useRecordingPaused();
  const { reducedMotion } = useDisplay();
  const { messages, outgoing } = state;
  const jumper = useMessageJump(end.ref, reducedMotion);
  const { isNew, isNewlySent } = useArrivals(messages, outgoing);
  const mineOf = (message: ConversationMessage) =>
    message.status === 'available' && message.author.personId !== state.peer?.personId;
  const lastMineSequence = [...messages].reverse().find(mineOf)?.sequence;
  const newestOfTheirs = messages.findLast(isTheirs(state.peer?.personId))?.sequence ?? 0;
  const friendTypes = useFriendTyping(typing, conversationId, newestOfTheirs) && !state.ended;
  const ownPersonId = ownPersonIdOf(state);
  const now = new Date();
  const { gap } = state;
  const awayFrom = firstAfter(messages, state.awayAfterSequence, gap);
  const newSinceFrom = firstAfter(messages, state.newSinceSequence, gap);
  useOpenAt(end, jumper.rowOf, opening.found === undefined ? newSinceFrom : undefined, CHAT_HEADER_ROOM);
  const { wordsIn, foot } = useFoundInList({ opening, end, jumper, under: CHAT_HEADER_ROOM });
  const jump = (sequence: number) => void jumper.jump(sequence, towards(controller, sequence));
  /** The first message after the ones that are missing. */
  const afterHole = (message: ConversationMessage | undefined) => gap !== undefined && message?.sequence === gap.before;
  const hole = <MissingMessages busy={state.loadingBetween} onShow={() => void controller.loadBetween()} />;
  const react = (message: AvailableTalkMessage, kind: MessageReactionKind, present: boolean) =>
    void controller.react(message.messageId, kind, present);
  return (
    <ChatScroll
      end={end}
      newest={newestKey(messages, outgoing, friendTypes)}
      older={{ more: state.hasOlder, loading: state.loadingOlder, load: () => void controller.loadOlder() }}
      offline={state.offline}
      under={CHAT_HEADER_ROOM}
      foot={foot}
      testID="conversation-messages"
    >
      {messages.length === 0 && outgoing.length === 0 ? (
        <Text variant="meta" color={theme.textQuiet} align="center">
          No messages yet. Say hello.
        </Text>
      ) : null}
      {groupByDay(messages, timeOf).map((group) => (
        <View key={group.key}>
          {afterHole(group.items[0]) ? hole : null}
          <DateCapsule label={capsuleLabel(group.at, now)} />
          <View role="list" accessibilityLabel={`Messages with ${name}, ${capsuleLabel(group.at, now)}`}>
            {group.items.map((message, index) => {
              const mine = mineOf(message);
              const step = stepOf(message);
              const next = group.items[index + 1];
              const lastOfRun = step !== undefined && endsRun(step, afterHole(next) ? undefined : stepOf(next));
              return (
                <View
                  key={message.sequence}
                  ref={jumper.register(message.sequence)}
                  tabIndex={opening.found?.sequence === message.sequence ? -1 : undefined}
                  collapsable={false}
                  role="listitem"
                  style={styles.item}
                >
                  {index > 0 && afterHole(message) ? hole : null}
                  {message.sequence === newSinceFrom ? <NewSinceLine /> : null}
                  {message.sequence === awayFrom ? <AwayDivider /> : null}
                  {message.status === 'unavailable' ? (
                    <RemovedMessage mine={mine} />
                  ) : (
                    <Arriving when={!mine && isNew(message.sequence)}>
                      <TalkMessage
                        message={message}
                        all={messages}
                        wishes={state.wishes}
                        mine={mine}
                        ownPersonId={ownPersonId}
                        lit={jumper.lit === message.sequence}
                        open={!state.ended}
                        body={bodyOf(
                          message,
                          wordsIn(message.sequence),
                          onTogether,
                          state,
                          controller,
                          recordingPaused,
                        )}
                        found={wordsIn(message.sequence)}
                        onReply={onReply}
                        onReact={react}
                        onReport={mine ? undefined : () => onReport(message)}
                        onJump={jump}
                      />
                    </Arriving>
                  )}
                  {lastOfRun && step !== undefined ? (
                    <RunTime
                      at={step.at}
                      mine={mine}
                      delivery={
                        mine && message.sequence === lastMineSequence && outgoing.length === 0
                          ? deliveryWord(message.sequence, state.peerReadThrough)
                          : undefined
                      }
                    />
                  ) : null}
                </View>
              );
            })}
          </View>
        </View>
      ))}
      <OutgoingList
        entries={outgoing}
        answered={(messageId) => answeredView(messageId, messages, ownPersonId)}
        isNewlySent={isNewlySent}
        onRetry={(commandId) => void controller.retry(commandId)}
        onDismiss={controller.dismiss}
        onSendWithoutQuote={(commandId) => void controller.sendWithoutQuote(commandId)}
      />
      <FriendTypingRow show={friendTypes} name={name} newest={newestOfTheirs} />
    </ChatScroll>
  );
}

/** What a message says: its words, or the card it shares with a way to read or watch it together. */
function bodyOf(
  message: Available,
  found: string | undefined,
  onTogether: MessageListProps['onTogether'],
  state: ThreadState,
  controller: ThreadController,
  recordingPaused: boolean,
): ChatMessageBody {
  const { body } = message;
  if (body.kind === 'text') return { kind: 'text', text: body.text };
  const root = rootOfCard(body.content);
  const { challenge } = body;
  return {
    kind: 'card',
    node: (
      <WorkCard
        card={body.content}
        note={body.note}
        found={found}
        challenge={
          challenge === undefined ? undefined : (
            <ChallengeBlock
              challenge={challenge}
              friend={state.peer?.displayName ?? 'your friend'}
              notice={state.challengeNotice?.messageId === message.messageId ? state.challengeNotice.reason : undefined}
              recordingPaused={recordingPaused}
              locking={state.lockingChallenge === message.messageId}
              onLock={(option) => void controller.lockChallenge(message.messageId, option)}
            />
          )
        }
        onTogether={onTogether === undefined || root === undefined ? undefined : () => onTogether(root)}
      />
    ),
  };
}

const styles = StyleSheet.create({ item: { marginTop: spacing[1] } });
