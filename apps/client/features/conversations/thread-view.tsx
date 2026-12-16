import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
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
import { Skeleton, StateBlock, useDisplay } from '@knowscroll/ui';
import { newCommandId } from '../../platform/command-id';
import { useDocumentTitle } from '../../platform/document-title';
import { FeedbackSheet } from '../feedback/feedback-sheet';
import { ChatColumn } from './chat-column';
import { ChatRail } from './chat-rail';
import { Composer } from './composer';
import { ConversationMenu } from './conversation-menu';
import { MessageList } from './message-list';
import { EndedNote } from './message-views';
import { sharedHere } from './shared-here';
import { conversationHasRail } from './talk-columns';
import { useTalkListLook } from './talk-list-look';
import { StartThreadSheet, rootOfCard, type ThreadRoot } from './start-thread-sheet';
import { ThreadHeader } from './thread-header';
import { useFollowEnd } from './use-follow-end';
import { useReply } from './use-reply';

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

/** What the screen shows before there is a thread to read, or nothing when the thread is ready. */
function unreadyView(
  state: ThreadState,
  controller: ThreadController,
  leaveToTalk: () => void,
  tone: StateTone,
): ReactNode {
  if (state.phase === 'loading')
    return (
      <View style={styles.body}>
        <Skeleton rows={4} label="Loading conversation" />
      </View>
    );
  if (state.phase === 'unavailable')
    return (
      <StateBlock
        tone={tone}
        title="This conversation isn’t available"
        body="It may have ended, or you may no longer have access."
        actions={[{ label: 'Back to Talk', role: 'link', href: '/conversations', onPress: leaveToTalk }]}
      />
    );
  if (state.phase === 'failed')
    return (
      <StateBlock
        tone={tone}
        title="Can’t open this conversation"
        body="Check your connection and try again."
        actions={[{ label: 'Try again', onPress: () => void controller.load() }]}
      />
    );
  return undefined;
}

interface ThreadMenuProps {
  readonly scope: AccountScope;
  readonly controller: ThreadController;
  readonly state: ThreadState;
  readonly name: string;
  readonly accountDeleted: boolean;
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly leaveToTalk: () => void;
  readonly onReport: () => void;
}

/** Mute, leave, report and block, each leaving Talk when it ends the conversation. */
function ThreadMenu({
  scope,
  controller,
  state,
  name,
  accountDeleted,
  visible,
  onClose,
  leaveToTalk,
  onReport,
}: ThreadMenuProps) {
  return (
    <ConversationMenu
      visible={visible}
      name={name}
      muted={state.muted}
      ended={state.ended}
      canBlock={!accountDeleted}
      onClose={onClose}
      onMute={(muted) => void controller.mute(muted)}
      onReport={onReport}
      onLeave={() => {
        onClose();
        void controller.leave().then((left) => {
          if (left) leaveToTalk();
        });
      }}
      onBlock={() => {
        onClose();
        const peerId = state.peer?.personId;
        if (peerId === undefined) return;
        void blockFriend(scope, newCommandId, peerId).then((blocked) => {
          if (blocked) leaveToTalk();
          else void controller.refresh();
        });
      }}
    />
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

/** One open conversation: header, messages, composer and options. */
export function Thread({ scope, controller, state, reference }: ThreadProps) {
  const router = useRouter();
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState<FeedbackTarget>();
  const [starting, setStarting] = useState<{ readonly root: ThreadRoot; readonly watch: boolean } | undefined>(
    undefined,
  );
  const reply = useReply(state.messages);
  const [draft, keepDraft] = useDraft(scope, reference.conversationId);
  // The "In this chat" rail sits at the right of the conversation when the chat keeps its room beside it (T3, D-328).
  const tone = useTalkListLook().tone;
  const railed = conversationHasRail(useDisplay().width);
  const end = useFollowEnd(`${state.phase}:${String(state.messages.length)}:${String(state.outgoing.length)}`);
  const leaveToTalk = () => router.replace('/conversations');
  const name = state.peer?.displayName ?? 'this person';
  // Their account is gone: nobody to block, and the note says what happened, not who left.
  const accountDeleted = state.peer?.displayName === DELETED_ACCOUNT_LABEL;
  useDocumentTitle(state.peer?.displayName ?? 'Conversation');

  const unready = unreadyView(state, controller, leaveToTalk, tone);
  if (unready !== undefined) return unready;
  const root = threadRootOf(state.messages);
  const peer = state.peer;
  const canStartThread = root !== undefined && peer !== undefined && !state.ended && !accountDeleted;
  const peerHandle = peer?.handle;
  return (
    <View style={[styles.ready, styles.row]}>
      <ChatColumn style={styles.main}>
        <ThreadHeader
          peer={state.peer}
          fallbackName={name}
          onBack={() => (router.canGoBack() ? router.back() : leaveToTalk())}
          onMenu={() => setMenu(true)}
          onStartThread={canStartThread ? () => setStarting({ root, watch: false }) : undefined}
        />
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
        <ThreadMenu
          scope={scope}
          controller={controller}
          state={state}
          name={name}
          accountDeleted={accountDeleted}
          visible={menu}
          onClose={() => setMenu(false)}
          leaveToTalk={leaveToTalk}
          onReport={() => {
            if (state.peer !== undefined) setReporting({ kind: 'person', person: reportedPerson(state.peer) });
          }}
        />
        <FeedbackSheet target={reporting} onClose={() => setReporting(undefined)} />
      </ChatColumn>
      {railed && peer !== undefined ? (
        <ChatRail
          peer={peer}
          shared={sharedHere(state.messages, peer)}
          complete={!state.hasOlder}
          onVisit={
            peerHandle === undefined || state.ended || accountDeleted
              ? undefined
              : () => router.push(`/visit/${encodeURIComponent(peerHandle)}`)
          }
          onStartThread={canStartThread ? () => setStarting({ root, watch: false }) : undefined}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  ready: { flex: 1 },
  row: { flexDirection: 'row' },
  main: { flex: 1, minWidth: 0, minHeight: 0 },
  body: { padding: layout.gutter },
});
