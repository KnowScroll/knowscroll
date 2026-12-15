import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  blockFriend,
  type AccountScope,
  type FeedbackTarget,
  type ThreadController,
  type ThreadState,
} from '@knowscroll/client-core';
import { DELETED_ACCOUNT_LABEL, type ConversationMessage, type DirectConversationRef } from '@knowscroll/contracts';
import { layout } from '@knowscroll/design-tokens';
import { Skeleton, StateBlock, useDisplay, type Spot } from '@knowscroll/ui';
import { newCommandId } from '../../platform/command-id';
import { useDocumentTitle } from '../../platform/document-title';
import { FeedbackSheet } from '../feedback/feedback-sheet';
import { ChatColumn } from './chat-column';
import { CHAT_HEADER_ROOM, ChatHeader } from './chat-header';
import { ChatRail } from './chat-rail';
import { Composer } from './composer';
import { MessageList } from './message-list';
import { EndedNote } from './message-views';
import { NameCard } from './name-card';
import type { ChatActions } from './name-card-parts';
import { PersonAvatar } from './person-avatar';
import { sharedHere } from './shared-here';
import { conversationHasRail } from './talk-columns';
import { useTalkListLook } from './talk-list-look';
import { StartThreadSheet, rootOfCard, type ThreadRoot } from './start-thread-sheet';
import { useCanVisit } from './use-can-visit';
import { useFollowEnd } from './use-follow-end';
import { useReply } from './use-reply';
import { useRestOfTalk } from './use-rest-of-talk';

/** The `tone` of a state block on Talk's ground. */
type StateTone = ReturnType<typeof useTalkListLook>['tone'];

const draftKey = (conversationId: string) => `talk.draft.${conversationId}`;

/** The unsent text of one conversation, kept in the account scope's storage so leaving and coming back keeps it. */
function useDraft(scope: AccountScope, conversationId: string) {
  const [draft, setDraft] = useState(() => scope.storage.get(draftKey(conversationId)) ?? '');
  const keepDraft = (text: string) => {
    setDraft(text);
    if (text === '') scope.storage.remove(draftKey(conversationId));
    else scope.storage.set(draftKey(conversationId), text);
  };
  return [draft, keepDraft] as const;
}

/** What stands under the header until there is a chat to read. */
function Unready({
  phase,
  tone,
  onRetry,
  onLeave,
}: {
  readonly phase: Exclude<ThreadState['phase'], 'ready'>;
  readonly tone: StateTone;
  readonly onRetry: () => void;
  readonly onLeave: () => void;
}) {
  return (
    <View style={styles.unready}>
      {phase === 'loading' ? (
        <Skeleton rows={4} label="Loading conversation" />
      ) : phase === 'unavailable' ? (
        <StateBlock
          tone={tone}
          title="This conversation isn’t available"
          body="It may have ended, or you may no longer have access."
          actions={[{ label: 'Back to Talk', role: 'link', href: '/conversations', onPress: onLeave }]}
        />
      ) : (
        <StateBlock
          tone={tone}
          title="Can’t open this conversation"
          body="Check your connection and try again."
          actions={[{ label: 'Try again', onPress: onRetry }]}
        />
      )}
    </View>
  );
}

/** The newest card shared in the conversation that is still there: what "Start a thread" would be about. */
export function threadRootOf(messages: readonly ConversationMessage[]): ThreadRoot | undefined {
  for (const message of [...messages].reverse()) {
    if (message.status !== 'available' || message.body.kind !== 'content') continue;
    const root = rootOfCard(message.body.content);
    if (root !== undefined) return root;
  }
  return undefined;
}

export interface ThreadProps {
  readonly scope: AccountScope;
  readonly controller: ThreadController;
  readonly state: ThreadState;
  readonly reference: DirectConversationRef;
}

const reportedPerson = (person: { personId: string; displayName: string; handle: string }) => ({
  personId: person.personId,
  displayName: person.displayName,
  handle: person.handle,
});

/** One open conversation: its header, messages, message box and the card behind the friend's name. */
export function Thread({ scope, controller, state, reference }: ThreadProps) {
  const router = useRouter();
  const rest = useRestOfTalk(scope, reference.conversationId);
  const [card, setCard] = useState<{ readonly open: boolean; readonly from?: Spot }>({ open: false });
  const [reporting, setReporting] = useState<FeedbackTarget>();
  const [starting, setStarting] = useState<{ readonly root: ThreadRoot; readonly watch: boolean } | undefined>(
    undefined,
  );
  const reply = useReply(state.messages);
  const [draft, keepDraft] = useDraft(scope, reference.conversationId);
  const tone = useTalkListLook().tone;
  const { width, breakpoint } = useDisplay();
  const end = useFollowEnd(`${state.phase}:${String(state.messages.length)}:${String(state.outgoing.length)}`);
  const leaveToTalk = () => router.replace('/conversations');
  // Talk's list knows who this is before the chat has been read.
  const peer = state.peer ?? (state.phase === 'unavailable' ? undefined : rest.peer);
  const ready = state.phase === 'ready';
  const name = peer?.displayName ?? (ready ? 'this person' : 'Conversation');
  // Their account is gone: nobody to block, and the note says what happened, not who left.
  const accountDeleted = peer?.displayName === DELETED_ACCOUNT_LABEL;
  const canVisit = useCanVisit(scope, state.ended || accountDeleted ? undefined : state.peer?.personId);
  useDocumentTitle(peer?.displayName ?? 'Conversation');

  const root = threadRootOf(state.messages);
  const canStartThread = root !== undefined && !state.ended && !accountDeleted;
  const actions: ChatActions | undefined =
    !ready || peer === undefined
      ? undefined
      : {
          peer,
          muted: state.muted,
          ended: state.ended,
          accountDeleted,
          shared: sharedHere(state.messages, peer, rest.threads),
          complete: !state.hasOlder,
          onUniverse: canVisit ? () => router.push(`/visit/${encodeURIComponent(peer.handle)}`) : undefined,
          onStartThread: canStartThread ? () => setStarting({ root, watch: false }) : undefined,
          onMute: (muted) => void controller.mute(muted),
          onLeave: () => {
            setCard({ open: false });
            void controller.leave().then((left) => {
              if (left) leaveToTalk();
            });
          },
          onBlock: () => {
            setCard({ open: false });
            void blockFriend(scope, newCommandId, peer.personId).then((blocked) => {
              if (blocked) leaveToTalk();
              else void controller.refresh();
            });
          },
          onReport: () => setReporting({ kind: 'person', person: reportedPerson(peer) }),
        };
  return (
    <View style={[styles.ready, styles.row]}>
      <ChatColumn style={styles.main}>
        <ChatHeader
          // From 1024 px Talk's list stands beside the chat, so there is nothing to go back to.
          back={
            breakpoint === 'desktop'
              ? undefined
              : { waiting: rest.waiting, onPress: () => (router.canGoBack() ? router.back() : leaveToTalk()) }
          }
          face={peer === undefined ? undefined : (size) => <PersonAvatar person={peer} size={size} />}
          name={name}
          onOpen={actions === undefined ? undefined : (from) => setCard({ open: true, from })}
        />
        {ready ? (
          <>
            <MessageList
              state={state}
              controller={controller}
              name={name}
              end={end}
              onReport={(message) =>
                setReporting({ kind: 'message', messageId: message.messageId, author: reportedPerson(message.author) })
              }
              onReply={reply.start}
              onWatchTogether={
                peer === undefined || accountDeleted || state.ended
                  ? undefined
                  : (target) => setStarting({ root: target, watch: true })
              }
            />
            <EndedNote>
              {!state.ended
                ? undefined
                : accountDeleted
                  ? 'This account was deleted. You can read it, but you can’t send anything more.'
                  : `${name} left this chat. You can still read it, but you can’t send anything more.`}
            </EndedNote>
            {state.ended ? null : (
              <Composer
                name={name}
                value={draft}
                onChange={keepDraft}
                focusSignal={reply.asked}
                replyTo={reply.target}
                onCancelReply={reply.clear}
                onSend={(text) => {
                  keepDraft('');
                  end.follow();
                  void controller.send({ kind: 'text', text }, reply.messageId);
                  reply.clear();
                }}
              />
            )}
          </>
        ) : (
          <Unready phase={state.phase} tone={tone} onRetry={() => void controller.load()} onLeave={leaveToTalk} />
        )}
        {actions === undefined ? null : (
          <NameCard
            {...actions}
            visible={card.open}
            from={card.from}
            onClose={() => setCard({ ...card, open: false })}
          />
        )}
        {starting !== undefined && peer !== undefined ? (
          <StartThreadSheet
            visible
            scope={scope}
            root={starting.root}
            peer={peer}
            purpose={starting.watch ? 'watch' : 'start'}
            onClose={() => setStarting(undefined)}
          />
        ) : null}
        <FeedbackSheet target={reporting} onClose={() => setReporting(undefined)} />
      </ChatColumn>
      {/* The panel stands beside the chat when the chat keeps its room (D-328). */}
      {actions !== undefined && conversationHasRail(width) ? <ChatRail {...actions} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  ready: { flex: 1 },
  row: { flexDirection: 'row' },
  main: { flex: 1, minWidth: 0, minHeight: 0 },
  unready: { flex: 1, paddingTop: CHAT_HEADER_ROOM, paddingHorizontal: layout.gutter },
});
