import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';
import {
  blockFriend,
  type AccountScope,
  type FeedbackTarget,
  type ThreadController,
  type ThreadState,
} from '@knowscroll/client-core';
import { DELETED_ACCOUNT_LABEL, type DirectConversationRef } from '@knowscroll/contracts';
import { layout } from '@knowscroll/design-tokens';
import { PlusMenu, Skeleton, StateBlock, useDisplay, type Spot } from '@knowscroll/ui';
import { newCommandId } from '../../platform/command-id';
import { useDocumentTitle } from '../../platform/document-title';
import { useFormatWords, useShows } from '../access/shown';
import { FeedbackSheet } from '../feedback/feedback-sheet';
import { useOpenFound } from '../talk-search/use-open-found';
import { useStartSearch } from '../talk-search/use-start-search';
import { ChatColumn } from './chat-column';
import { CHAT_HEADER_ROOM, ChatHeader } from './chat-header';
import { ChatRail } from './chat-rail';
import { DraftComposer } from './draft-composer';
import { useChatBack } from './list-beside';
import { MessageList } from './message-list';
import { EndedNote } from './message-views';
import { NameCard } from './name-card';
import type { ChatActions } from './name-card-parts';
import { PersonAvatar } from './person-avatar';
import { ShareIntoChatSheet } from './share-into-chat-sheet';
import { sharedHere } from './shared-here';
import { StartThreadSheet } from './start-thread-sheet';
import { conversationHasRail } from './talk-columns';
import { useTalkListLook } from './talk-list-look';
import { sharedRoots, type ThreadRoot } from './thread-roots';
import { useCanVisit } from './use-can-visit';
import { useFollowEnd } from './use-follow-end';
import { useReply } from './use-reply';
import { useRestOfTalk } from './use-rest-of-talk';

/** The `tone` of a state block on Talk's ground. */
type StateTone = ReturnType<typeof useTalkListLook>['tone'];

const draftKey = (conversationId: string) => `talk.draft.${conversationId}`;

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

export interface ThreadProps {
  readonly scope: AccountScope;
  readonly controller: ThreadController;
  readonly state: ThreadState;
  readonly reference: DirectConversationRef;
  /** The cursor starts in the box. */
  readonly writing?: boolean;
}

const reportedPerson = (person: { personId: string; displayName: string; handle: string }) => ({
  personId: person.personId,
  displayName: person.displayName,
  handle: person.handle,
});

/** One open conversation: its header, messages, message box and the card behind the friend's name. */
export function Thread({ scope, controller, state, reference, writing = false }: ThreadProps) {
  const router = useRouter();
  const formats = useFormatWords();
  const rest = useRestOfTalk(scope, reference.conversationId);
  const [card, setCard] = useState<{ readonly open: boolean; readonly from?: Spot }>({ open: false });
  const [reporting, setReporting] = useState<FeedbackTarget>();
  const plus = useRef<HostInstance>(null);
  const [menu, setMenu] = useState<{ readonly open: boolean; readonly from?: Spot }>({ open: false });
  const [sharing, setSharing] = useState(false);
  /** Starting a thread: about the card it came from, or about whatever is shared here. */
  const [starting, setStarting] = useState<{ readonly open: boolean; readonly about?: ThreadRoot }>({ open: false });
  /** What to open once the sheet before it has gone: a phone shows only one at a time. */
  const next = useRef<() => void>(undefined);
  const openNext = () => {
    const open = next.current;
    next.current = undefined;
    open?.();
  };
  const reply = useReply(state.messages);
  /** The server hears that the person writes: the friend may see dots (D-507). */
  const noteWriting = (text: string) => {
    if (text.trim() !== '') scope.noteWriting(reference);
  };
  const tone = useTalkListLook().tone;
  const { width, breakpoint } = useDisplay();
  const opening = useOpenFound({ ready: state.phase === 'ready', openAt: controller.openAt });
  const end = useFollowEnd(
    [state.phase, opening.waits, state.messages.length, state.outgoing.length].map(String).join(':'),
  );
  // From 1024 px Talk's list stands beside the chat, and turns into the results.
  const hasList = breakpoint === 'desktop';
  const search = useStartSearch(scope, hasList);
  const leaveToTalk = () => router.replace('/conversations');
  const back = useChatBack(rest.waiting, hasList, () => (router.canGoBack() ? router.back() : leaveToTalk()));
  // Talk's list knows who this is before the chat has been read.
  const peer = state.peer ?? (state.phase === 'unavailable' ? undefined : rest.peer);
  const ready = state.phase === 'ready';
  const name = peer?.displayName ?? (ready ? 'this person' : 'Conversation');
  // Their account is gone: nobody to block, and the note says what happened, not who left.
  const accountDeleted = peer?.displayName === DELETED_ACCOUNT_LABEL;
  const canVisit = useCanVisit(scope, state.ended || accountDeleted ? undefined : state.peer?.personId);
  useDocumentTitle(peer?.displayName ?? 'Conversation');

  const roots = sharedRoots(state.messages);
  // Nothing more can be said in a chat that has ended, so nothing can be added to it either.
  const open = ready && peer !== undefined && !state.ended && !accountDeleted;
  const mayStart = useShows()('start:thread') && open;
  const share = () => setSharing(true);
  const startThread = () => setStarting({ open: true });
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
          onStartThread: mayStart ? startThread : undefined,
          onSearch: () => search(reference.conversationId),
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
          back={back}
          face={peer === undefined ? undefined : (size) => <PersonAvatar person={peer} size={size} />}
          name={name}
          onOpen={actions === undefined ? undefined : (from) => setCard({ open: true, from })}
        />
        {ready && !opening.waits ? (
          <>
            <MessageList
              state={state}
              controller={controller}
              name={name}
              typing={scope.friendTyping}
              conversationId={reference.conversationId}
              end={end}
              opening={opening}
              onReport={(message) =>
                setReporting({ kind: 'message', messageId: message.messageId, author: reportedPerson(message.author) })
              }
              onReply={reply.start}
              onTogether={mayStart ? (about) => setStarting({ open: true, about }) : undefined}
            />
            <EndedNote>
              {!state.ended
                ? undefined
                : accountDeleted
                  ? 'This account was deleted. You can read it, but you can’t send anything more.'
                  : `${name} left this chat. You can still read it, but you can’t send anything more.`}
            </EndedNote>
            {state.ended ? null : (
              <DraftComposer
                scope={scope}
                draftKey={draftKey(reference.conversationId)}
                name={name}
                onWrite={noteWriting}
                focusSignal={reply.asked + (writing ? 1 : 0)}
                replyTo={reply.target}
                onCancelReply={reply.clear}
                plusPlace={plus}
                plusOpen={menu.open}
                onPlus={
                  open
                    ? () => plus.current?.measureInWindow((x, y, size) => setMenu({ open: true, from: { x, y, size } }))
                    : undefined
                }
                onSend={(text) => {
                  end.follow();
                  void controller.send({ kind: 'text', text }, reply.messageId);
                  reply.clear();
                }}
              />
            )}
          </>
        ) : (
          <Unready
            phase={state.phase === 'ready' ? 'loading' : state.phase}
            tone={tone}
            onRetry={() => void controller.load()}
            onLeave={leaveToTalk}
          />
        )}
        {actions === undefined ? null : (
          <NameCard
            {...actions}
            visible={card.open}
            from={card.from}
            onClose={() => setCard({ ...card, open: false })}
          />
        )}
        {peer === undefined ? null : (
          <>
            <PlusMenu
              visible={menu.open && open}
              label="Share or start"
              from={menu.from}
              onClose={() => setMenu({ ...menu, open: false })}
              rows={[
                {
                  icon: 'share',
                  label: `Share a ${formats}`,
                  detail: 'Send something from Keep or Explore',
                  onPress: share,
                  testID: 'plus-share',
                },
                ...(mayStart
                  ? [
                      {
                        icon: 'branch' as const,
                        label: 'Start a thread',
                        detail: `Read a series with ${name}, part by part`,
                        onPress: startThread,
                        testID: 'plus-thread',
                      },
                    ]
                  : []),
              ]}
              testID="chat-plus-menu"
            />
            <ShareIntoChatSheet
              visible={sharing && open}
              scope={scope}
              name={name}
              onClose={() => setSharing(false)}
              onShare={({ target, metadata }, note) => {
                end.follow();
                void controller.send(
                  { kind: 'content', target, ...(note === undefined ? {} : { note }) },
                  undefined,
                  metadata,
                );
              }}
            />
            <StartThreadSheet
              visible={starting.open && open}
              scope={scope}
              roots={starting.about === undefined ? roots : [starting.about]}
              peer={peer}
              together={starting.about !== undefined}
              onShareFirst={() => {
                next.current = share;
                setStarting({ open: false });
              }}
              onClose={() => setStarting({ ...starting, open: false })}
              onGone={openNext}
            />
          </>
        )}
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
