import { StyleSheet, View } from 'react-native';
import {
  capsuleLabel,
  dayKey,
  deliveryWord,
  endsRun,
  type RunStep,
  type ThreadController,
  type ThreadState,
} from '@knowscroll/client-core';
import type { ConversationMessage, MessageReactionKind } from '@knowscroll/contracts';
import { spacing } from '@knowscroll/design-tokens';
import { DateCapsule, Text, useDisplay, useTalkTheme } from '@knowscroll/ui';
import { useRecordingPaused } from '../../providers/use-recording-paused';
import { ChallengeBlock } from './challenge-block';
import { Arriving, ChatScroll, newestKey, OutgoingList, useArrivals, useOpenAt } from './chat-scroll';
import { AwayDivider, ContentCard, firstAwayMessage, NewSinceLine, RemovedMessage, RunTime } from './message-views';
import { rootOfCard, type ThreadRoot } from './start-thread-sheet';
import { TalkMessage, type AvailableTalkMessage, type TalkMessageBody } from './talk-message';
import type { FollowEnd } from './use-follow-end';
import { useMessageJump } from './use-message-jump';

type Available = Extract<ConversationMessage, { status: 'available' }>;

/** Messages grouped under a day capsule; a tombstone has no time and stays in the day before it. */
function dividedByDay(messages: readonly ConversationMessage[]) {
  const groups: { key: string; at: Date; items: ConversationMessage[] }[] = [];
  for (const message of messages) {
    const at = message.status === 'available' ? new Date(message.recordedAt) : undefined;
    const last = groups.at(-1);
    if (at === undefined && last !== undefined) last.items.push(message);
    else if (last !== undefined && at !== undefined && last.key === dayKey(at)) last.items.push(message);
    else if (at !== undefined) groups.push({ key: dayKey(at), at, items: [message] });
    else groups.push({ key: 'removed', at: new Date(), items: [message] });
  }
  return groups;
}

/** A message as the grouping into runs sees it; a removed message has none and breaks the run. */
const stepOf = (message: ConversationMessage | undefined): RunStep | undefined =>
  message?.status === 'available' ? { authorId: message.author.personId, at: new Date(message.recordedAt) } : undefined;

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
  readonly end: FollowEnd;
  /** Reports another person's message. */
  readonly onReport: (message: Available) => void;
  /** Starts a reply to a message (the chip waits above the message box). */
  readonly onReply: (message: AvailableTalkMessage) => void;
  /** Starts a thread about a shared card with the other person. Absent once the conversation ended. */
  readonly onWatchTogether?: ((root: ThreadRoot) => void) | undefined;
}

/**
 * The messages by day, in the Talk look: a capsule for every day, bubbles in runs with the time under the
 * last of each (and Sent or Seen under the person's own latest), and the ones still being sent. A reply
 * quotes its original and jumps to it; a message can be replied to, reacted to, copied and reported
 * (`TalkMessage`). What arrives while the chat is open pops in (D-504).
 */
export function MessageList({ state, controller, name, end, onReport, onReply, onWatchTogether }: MessageListProps) {
  const theme = useTalkTheme();
  const recordingPaused = useRecordingPaused();
  const { reducedMotion } = useDisplay();
  const { messages, outgoing } = state;
  const jumper = useMessageJump(end.ref, reducedMotion);
  const { isNew, isNewlySent } = useArrivals(messages, outgoing);
  const mineOf = (message: ConversationMessage) =>
    message.status === 'available' && message.author.personId !== state.peer?.personId;
  const lastMineSequence = [...messages].reverse().find(mineOf)?.sequence;
  const ownPersonId = ownPersonIdOf(state);
  const now = new Date();
  const awayFrom = firstAwayMessage(messages, state.awayAfterSequence);
  const newSinceFrom = firstAwayMessage(messages, state.newSinceSequence);
  useOpenAt(end, jumper.rowOf, newSinceFrom);
  const jump = (sequence: number) =>
    void jumper.jump(sequence, { hasOlder: () => controller.getState().hasOlder, loadOlder: controller.loadOlder });
  const react = (message: AvailableTalkMessage, kind: MessageReactionKind, present: boolean) =>
    void controller.react(message.messageId, kind, present);
  return (
    <ChatScroll
      end={end}
      newest={newestKey(messages, outgoing)}
      older={{ more: state.hasOlder, loading: state.loadingOlder, load: () => void controller.loadOlder() }}
      offline={state.offline}
      testID="conversation-messages"
    >
      {messages.length === 0 && outgoing.length === 0 ? (
        <Text variant="meta" color={theme.textQuiet} align="center">
          No messages yet. Say hello.
        </Text>
      ) : null}
      {dividedByDay(messages).map((group) => (
        <View key={group.key + String(group.items[0]?.sequence)}>
          <DateCapsule label={capsuleLabel(group.at, now)} />
          <View role="list" accessibilityLabel={`Messages with ${name}, ${capsuleLabel(group.at, now)}`}>
            {group.items.map((message, index) => {
              const mine = mineOf(message);
              const step = stepOf(message);
              const lastOfRun = step !== undefined && endsRun(step, stepOf(group.items[index + 1]));
              return (
                <View
                  key={message.sequence}
                  ref={jumper.register(message.sequence)}
                  collapsable={false}
                  role="listitem"
                  style={styles.item}
                >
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
                        body={bodyOf(message, onWatchTogether, state, controller, recordingPaused)}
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
        messages={messages}
        isNewlySent={isNewlySent}
        onRetry={(commandId) => void controller.retry(commandId)}
        onDismiss={controller.dismiss}
        onSendWithoutQuote={(commandId) => void controller.sendWithoutQuote(commandId)}
      />
    </ChatScroll>
  );
}

/** What a message says: its words, or the card it shares with a way to watch it together. */
function bodyOf(
  message: Available,
  onWatchTogether: MessageListProps['onWatchTogether'],
  state: ThreadState,
  controller: ThreadController,
  recordingPaused: boolean,
): TalkMessageBody {
  const { body } = message;
  if (body.kind === 'text') return { kind: 'text', text: body.text };
  const root = rootOfCard(body.content);
  const { challenge } = body;
  return {
    kind: 'card',
    node: (
      <ContentCard
        card={body.content}
        note={body.note}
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
        onWatchTogether={onWatchTogether === undefined || root === undefined ? undefined : () => onWatchTogether(root)}
      />
    ),
  };
}

const styles = StyleSheet.create({ item: { marginTop: spacing[1] } });
