import { StyleSheet, View } from 'react-native';
import {
  answeredView,
  capsuleLabel,
  endsRun,
  firstAfter,
  groupByDay,
  invitesAfter,
  inviteWords,
  towards,
  type ContentThreadController,
  type ContentThreadState,
  type OutgoingMessage,
  type OutgoingThreadMessage,
  type RunStep,
} from '@knowscroll/client-core';
import type { MessageReactionKind, ThreadEpisode, ThreadInvite, ThreadMessage } from '@knowscroll/contracts';
import { spacing } from '@knowscroll/design-tokens';
import { DateCapsule, TalkBubble, Text, useDisplay, useTalkTheme } from '@knowscroll/ui';
import { Arriving, ChatScroll, newestKey, OutgoingList, useArrivals, useOpenAt } from '../conversations/chat-scroll';
import { AwayDivider, MissingMessages, NewSinceLine, RemovedMessage, RunTime } from '../conversations/message-views';
import { hasMouse, type ChatMessageBody } from '../conversations/chat-message';
import { TalkMessage, type AvailableTalkMessage } from '../conversations/talk-message';
import type { FollowEnd } from '../conversations/use-follow-end';
import { useMessageJump } from '../conversations/use-message-jump';
import { MarkedText } from '../talk-search/marked-text';
import { useFoundInList } from '../talk-search/use-found-in-list';
import type { OpenFound } from '../talk-search/use-open-found';
import { SnippetCard } from './snippet-card';

/** One thing in the thread's timeline: a message, or a friend who was invited. */
type Entry =
  | { readonly kind: 'message'; readonly message: ThreadMessage }
  | { readonly kind: 'invite'; readonly invite: ThreadInvite }
  /** Messages are missing here (D-511). */
  | { readonly kind: 'missing' };

/**
 * The messages in the order they were said. The line about a friend who was invited stands under the message that was the
 * newest then (D-510), and waits while that one is missing (`gap`, D-511).
 */
export function timeline(
  messages: readonly ThreadMessage[],
  invites: readonly ThreadInvite[] = [],
  hasOlder = false,
  gap?: ContentThreadState['gap'],
): Entry[] {
  const lines = invitesAfter(invites, messages, hasOlder, gap);
  const linesUnder = (sequence: number): Entry[] =>
    (lines.get(sequence) ?? []).map((invite) => ({ kind: 'invite', invite }));
  const entries: Entry[] = linesUnder(0);
  for (const message of messages) {
    if (message.sequence === gap?.before) entries.push({ kind: 'missing' });
    entries.push({ kind: 'message', message }, ...linesUnder(message.sequence));
  }
  return entries;
}

function timeOf(entry: Entry): Date | undefined {
  if (entry.kind === 'invite') return new Date(entry.invite.invitedAt);
  if (entry.kind === 'missing') return undefined;
  return entry.message.status === 'available' ? new Date(entry.message.recordedAt) : undefined;
}

/** A message as the grouping into runs sees it; an invitation or a removed message has none and breaks the run. */
function runStepOf(entry: Entry | undefined): RunStep | undefined {
  return entry?.kind === 'message' && entry.message.status === 'available'
    ? { authorId: entry.message.author.personId, at: new Date(entry.message.recordedAt) }
    : undefined;
}

/** The time to show under this entry: only the last message of a run carries one. */
function runEndTime(entry: Entry, next: Entry | undefined): Date | undefined {
  const step = runStepOf(entry);
  return step !== undefined && endsRun(step, runStepOf(next)) ? step.at : undefined;
}

/** Whether this is the first message of a run: the one with its author's name above it. */
const startsRun = (before: Entry | undefined, entry: Entry): boolean => {
  const last = runStepOf(before);
  return last === undefined || endsRun(last, runStepOf(entry));
};

type AvailableMessage = Extract<ThreadMessage, { status: 'available' }>;

/** What a message says: its words, or the snippet it shares (with the note above it). */
function bodyOf(
  message: AvailableMessage,
  mine: boolean,
  found: string | undefined,
  partOf: (assetId: string) => string | undefined,
  onOpenSnippet: (messageId: string) => void,
  theme: ReturnType<typeof useTalkTheme>,
): ChatMessageBody {
  if (message.body.kind === 'text') return { kind: 'text', text: message.body.text };
  const { snippet, note } = message.body;
  return {
    kind: 'card',
    node: (
      <View style={styles.snippet}>
        {note === undefined ? null : (
          <TalkBubble mine={mine} by={message.author.personId} tail={false}>
            <MarkedText
              variant="bubble"
              color={mine ? theme.bubbleOwn.text : theme.bubbleOther.text}
              selectable={hasMouse()}
              found={found}
            >
              {note}
            </MarkedText>
          </TalkBubble>
        )}
        <SnippetCard
          snippet={snippet}
          partLabel={partOf(snippet.content.target.assetId)}
          onOpen={() => onOpenSnippet(message.messageId)}
        />
      </View>
    ),
  };
}

/** A sending bubble: its words, or what a shared moment is called while it goes. */
function outgoingAsMessage(entry: OutgoingThreadMessage): OutgoingMessage {
  const words =
    entry.body.kind === 'text'
      ? entry.body.text
      : entry.body.anchor.kind === 'reel_range'
        ? 'Sharing a moment…'
        : entry.body.anchor.kind === 'scroll_passage'
          ? 'Sharing a passage…'
          : 'Sharing a part of a Scroll…';
  return {
    commandId: entry.commandId,
    status: entry.status,
    body: { kind: 'text', text: words },
    ...(entry.replyTo === undefined ? {} : { replyTo: entry.replyTo }),
  };
}

export interface ThreadMessagesProps {
  readonly state: ContentThreadState;
  readonly controller: ContentThreadController;
  /** The caller's own public person ID: their messages sit on the right. */
  readonly ownPersonId: string | undefined;
  readonly episodes: readonly ThreadEpisode[];
  readonly end: FollowEnd;
  /** The message that a search opened this thread at, if one did. */
  readonly opening: OpenFound;
  /** How much of the top is under a see-through header: the messages scroll under it, and start below it. */
  readonly under?: number;
  readonly onOpenSnippet: (messageId: string) => void;
  /** Starts a reply to a message (the chip waits above the message box). */
  readonly onReply: (message: AvailableTalkMessage) => void;
  /** Reports another person's message. */
  readonly onReport: (message: AvailableTalkMessage) => void;
}

/**
 * The thread's messages by day, in the Talk look: a capsule for every day, the author named above each
 * other person's run in their own colour, bubbles with the time under the last of each, and what is still being sent. A
 * message has the whole menu (reply, react, copy, report) and a reply's quote jumps to its original. What arrives while the
 * thread is open pops in (D-504).
 */
export function ThreadMessages({
  state,
  controller,
  ownPersonId,
  episodes,
  end,
  opening,
  under = 0,
  onOpenSnippet,
  onReply,
  onReport,
}: ThreadMessagesProps) {
  const theme = useTalkTheme();
  const { reducedMotion } = useDisplay();
  const jumper = useMessageJump(end.ref, reducedMotion);
  const outgoing = state.outgoing.map(outgoingAsMessage);
  const { isNew, isNewlySent } = useArrivals(state.messages, outgoing);
  const now = new Date();
  const series = state.sequence === 'series';
  const partOf = (assetId: string) => {
    const part = series ? episodes.find((episode) => episode.assetId === assetId)?.part : undefined;
    return part === undefined ? undefined : `Part ${String(part)}`;
  };
  const mineOf = (message: ThreadMessage) => message.status === 'available' && message.author.personId === ownPersonId;
  const { gap } = state;
  const awayFrom = firstAfter(state.messages, state.awayAfterSequence, gap);
  const newSinceFrom = firstAfter(state.messages, state.newSinceSequence, gap);
  useOpenAt(end, jumper.rowOf, opening.found === undefined ? newSinceFrom : undefined, under);
  const { wordsIn, foot } = useFoundInList({ opening, end, jumper, under });
  const jump = (sequence: number) => void jumper.jump(sequence, towards(controller, sequence));
  const react = (message: AvailableTalkMessage, kind: MessageReactionKind, present: boolean) =>
    void controller.react(message.messageId, kind, present);
  return (
    <ChatScroll
      end={end}
      newest={`${newestKey(state.messages, outgoing)}:${String(state.invites.length)}`}
      older={{ more: state.hasOlder, loading: state.loadingOlder, load: () => void controller.loadOlder() }}
      offline={state.offline}
      under={under}
      foot={foot}
      testID="thread-messages"
    >
      {state.messages.length === 0 && outgoing.length === 0 ? (
        <Text variant="meta" color={theme.textQuiet} align="center">
          Nothing said yet. Say why you’re sharing it, or let it speak.
        </Text>
      ) : null}
      {groupByDay(timeline(state.messages, state.invites, state.hasOlder, gap), timeOf).map((group) => (
        <View key={group.key}>
          <DateCapsule label={capsuleLabel(group.at, now)} />
          <View role="list" accessibilityLabel={`Messages in this thread, ${capsuleLabel(group.at, now)}`}>
            {group.items.map((entry, index) => {
              if (entry.kind === 'invite')
                return (
                  <InviteLine
                    key={`invite-${entry.invite.person.personId}`}
                    invite={entry.invite}
                    ownPersonId={ownPersonId}
                  />
                );
              if (entry.kind === 'missing')
                return (
                  <View key="missing" role="listitem">
                    <MissingMessages busy={state.loadingBetween} onShow={() => void controller.loadBetween()} />
                  </View>
                );
              const { message } = entry;
              const mine = mineOf(message);
              const endTime = runEndTime(entry, group.items[index + 1]);
              return (
                <View
                  key={message.sequence}
                  ref={jumper.register(message.sequence)}
                  tabIndex={opening.found?.sequence === message.sequence ? -1 : undefined}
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
                      {mine || !startsRun(group.items[index - 1], entry) ? null : (
                        <View style={styles.who}>
                          <Text variant="metaS" color={theme.nameOf(message.author.personId)}>
                            {message.author.displayName}
                          </Text>
                        </View>
                      )}
                      <TalkMessage
                        message={message}
                        all={state.messages}
                        wishes={state.wishes}
                        mine={mine}
                        group
                        ownPersonId={ownPersonId}
                        lit={jumper.lit === message.sequence}
                        open
                        body={bodyOf(message, mine, wordsIn(message.sequence), partOf, onOpenSnippet, theme)}
                        found={wordsIn(message.sequence)}
                        onReply={onReply}
                        onReact={react}
                        onReport={mine ? undefined : onReport}
                        onJump={jump}
                      />
                    </Arriving>
                  )}
                  {endTime === undefined ? null : <RunTime at={endTime} mine={mine} />}
                </View>
              );
            })}
          </View>
        </View>
      ))}
      <OutgoingList
        entries={outgoing}
        answered={(messageId) => answeredView(messageId, state.messages, ownPersonId)}
        isNewlySent={isNewlySent}
        onRetry={(commandId) => void controller.retry(commandId)}
        onDismiss={controller.dismiss}
        onSendWithoutQuote={(commandId) => void controller.sendWithoutQuote(commandId)}
      />
    </ChatScroll>
  );
}

/** "Ravi Menon invited Kenji Mori. They can read everything already said here." Everybody sees it, and it is no message. */
function InviteLine({
  invite,
  ownPersonId,
}: {
  readonly invite: ThreadInvite;
  readonly ownPersonId: string | undefined;
}) {
  const theme = useTalkTheme();
  return (
    <View role="listitem" style={styles.invite} testID="invite-line">
      <Text variant="notice" color={theme.textQuiet} align="center">
        {inviteWords(invite, ownPersonId).map(({ words, name }, n) =>
          name ? (
            <Text key={n} variant="uiS" color={theme.text}>
              {words}
            </Text>
          ) : (
            words
          ),
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { marginTop: spacing[1] },
  who: { marginTop: spacing[2], marginBottom: 3, marginLeft: 2 },
  invite: { alignSelf: 'center', maxWidth: 320, marginVertical: spacing[4], paddingHorizontal: spacing[3] },
  snippet: { gap: spacing[2], maxWidth: '100%' },
});
