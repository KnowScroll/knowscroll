import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  aboutThread,
  answersKey,
  callForBar,
  peopleInThread,
  revealToOpen,
  threadStanding,
  type AccountScope,
  type ContentThreadController,
  type ContentThreadState,
  type FeedbackTarget,
} from '@knowscroll/client-core';
import type {
  ContentThreadRef,
  PublicPersonRef,
  ReelDocument,
  SendThreadBody,
  ThreadEpisode,
} from '@knowscroll/contracts';
import { spacing } from '@knowscroll/design-tokens';
import { useDisplay, type ReelPositionHandle } from '@knowscroll/ui';
import { useMadeToOrder } from '../../providers/made-to-order';
import { ChatColumn } from '../conversations/chat-column';
import { CHAT_HEADER_ROOM, ChatHeader, type ChatHeaderProps } from '../conversations/chat-header';
import { Composer } from '../conversations/composer';
import { useFollowEnd } from '../conversations/use-follow-end';
import { useReply } from '../conversations/use-reply';
import { FeedbackSheet } from '../feedback/feedback-sheet';
import { AsksBar } from '../scenarios/asks-bar';
import { BranchSheets } from '../scenarios/branch-sheets';
import { useMarkHere } from '../scenarios/use-mark-here';
import { useScenarioBoard } from '../scenarios/use-scenarios';
import { useThreadBranches } from '../scenarios/use-thread-branches';
import { CallBar, CallCard } from './call-together';
import { NextPartButton } from './next-part-button';
import { useOwnPlace } from './own-place';
import { ShareMomentSheet } from './share-moment-sheet';
import { ThreadCard, ThreadPanel } from './thread-card';
import { othersIn, type ThreadActions } from './thread-card-parts';
import { readInThreadHref, snippetHref } from './thread-links';
import { ThreadMessages } from './thread-messages';
import { ThreadPlayer } from './thread-player';
import { useThreadCalls } from './use-thread-calls';
import { useThreadPlaces } from './use-thread-places';
import { WorldCluster } from './world-cluster';

/** How wide your part is in the header. */
const MIDDLE = 54;

const draftKey = (threadId: string) => `thread.draft.${threadId}`;

/** The unsent text of one thread, kept in the account scope's storage so leaving and coming back keeps it. */
function useDraft(scope: AccountScope, threadId: string) {
  const [draft, setDraft] = useState(() => scope.storage.get(draftKey(threadId)) ?? '');
  const keepDraft = (text: string) => {
    setDraft(text);
    if (text === '') scope.storage.remove(draftKey(threadId));
    else scope.storage.set(draftKey(threadId), text);
  };
  return [draft, keepDraft] as const;
}

const reported = ({ personId, displayName, handle }: PublicPersonRef) => ({ personId, displayName, handle });

export interface ThreadViewProps {
  readonly scope: AccountScope;
  readonly thread: ContentThreadRef;
  readonly controller: ContentThreadController;
  readonly state: ContentThreadState;
  readonly title: string;
  readonly back: ChatHeaderProps['back'];
  readonly onLeft: () => void;
}

/**
 * One open thread (D-509): the worlds around your part over its name, one round button for your next part, the messages, and
 * the thread card behind the name. From 1024 px the card lies beside the messages. A Reel plays under the header once the
 * person presses Watch; a Scroll is read on its own page.
 */
export function ThreadView({ scope, thread, controller, state, title, back, onLeft }: ThreadViewProps) {
  const router = useRouter();
  const wide = useDisplay().breakpoint === 'desktop';
  useMarkHere(scope, thread.threadId);
  const { episodes, participants } = state;
  const series = state.sequence === 'series';
  // Where the people of a series are (D-065). This screen's player and the thread's reader are all that tell it of this person.
  const parties = useThreadPlaces(scope, thread);
  const { places } = parties.state;
  const ownPlace = places.find((place) => place.you);
  const known = threadStanding(episodes, ownPlace);
  // Until the places are read, the next part could be the wrong one, so nothing names one.
  const standing =
    known !== undefined && series && parties.state.phase === 'loading' ? { ...known, next: undefined } : known;
  const reportPlace = useCallback(
    (part: number, at: 'on' | 'finished') => {
      void parties.controller.report(part, at);
    },
    [parties.controller],
  );
  /** The part opened last on this device, for the branch map (X04). */
  const last = useOwnPlace(scope, thread.threadId);
  const [draft, keepDraft] = useDraft(scope, thread.threadId);
  const [card, setCard] = useState(false);
  // Beside the messages the card lies open already, so a window that grew that wide closes the sheet.
  if (wide && card) setCard(false);
  const [watching, setWatching] = useState<string>();
  /** The player was just put away, and its buttons with it: the focus goes back to the conversation. */
  const [putAway, setPutAway] = useState(false);
  const [moment, setMoment] = useState<ShareableMoment>();
  const reply = useReply(state.messages);
  const [reporting, setReporting] = useState<FeedbackTarget>();
  // What if and Another perspective are a way into Scrolls made to order: every part of them is drawn, and read, only while the
  // API says those are on (D-436).
  const madeToOrder = useMadeToOrder();
  const board = useScenarioBoard(scope, thread, madeToOrder);
  const positionRef = useRef<ReelPositionHandle>(null);
  const end = useFollowEnd(
    `${String(state.messages.length)}:${String(board.state.cards.length)}:${answersKey(board.state.cards)}`,
  );

  const ownPersonId = participants.find((participant) => participant.you)?.person.personId;
  // "Call it together" (D-155): the calls of the series' parts, and the one the person has open.
  const calls = useThreadCalls(scope, thread, series);
  const [callPart, setCallPart] = useState<number>();
  const barCall = callForBar(calls.state.calls, calls.seen);
  const { markSeen } = calls;
  // The newest reveal the person has not seen on this device opens in the thread as soon as it is there (T3 frame 5), when
  // their own shared place says they finished that part, and never over a call they already have open (D-389). The server
  // sends picks only for a call revealed to this reader (D-155); this only shows it. Any other reveal stays on the bar.
  // It is adjusted while rendering, so the card does not vanish the moment it is marked as seen.
  const waitingReveal = revealToOpen(calls.state.calls, calls.seen, ownPlace);
  if (callPart === undefined && waitingReveal !== undefined) setCallPart(waitingReveal.part);
  const openCall = calls.state.calls.find((call) => call.part === callPart);
  useEffect(() => {
    if (openCall?.stage === 'revealed') markSeen(openCall);
  }, [openCall, markSeen]);
  const branches = useThreadBranches({
    scope,
    thread,
    title,
    state,
    board,
    selectedAssetId: last.selected ?? standing?.here.assetId,
    onBranchStarted: () => {
      end.follow();
      // The new card is below the fold: show it once the branches are read and laid out.
      setTimeout(() => end.ref.current?.scrollToEnd({ animated: false }), 150);
    },
  });

  const hrefOf = (episode: ThreadEpisode) =>
    episode.kind === 'reel' ? undefined : readInThreadHref(thread, episode.assetId, series ? episode.part : undefined);
  const openPart = (episode: ThreadEpisode) => {
    last.select(episode.assetId);
    const href = hrefOf(episode);
    if (href === undefined) {
      setPutAway(false);
      setWatching(episode.assetId);
    } else router.push(href);
  };
  const reel = episodes.find((episode) => episode.assetId === watching);
  const actions: ThreadActions | undefined =
    standing === undefined
      ? undefined
      : {
          title,
          about: aboutThread(state.sequence, episodes),
          people: peopleInThread(participants),
          standing,
          episodes,
          participants,
          places,
          calls: calls.state.calls,
          muted: state.muted,
          hiding: series
            ? {
                on: parties.state.hidden,
                busy: parties.state.saving || parties.state.phase !== 'ready',
                onChange: (hidden) => void parties.controller.setHidden(hidden),
              }
            : undefined,
          hrefOf,
          onOpen: openPart,
          onCall: setCallPart,
          onMap: madeToOrder && branches.mapOffered ? branches.map.show : undefined,
          onMute: (muted) => void controller.mute(muted),
          onLeave: () => {
            setCard(false);
            void controller.leave().then((left) => left && onLeft());
          },
          onReport: (person) => setReporting({ kind: 'person', person: reported(person) }),
        };
  // The Reel that is playing already needs no button to open it.
  const next = standing?.next?.assetId === watching ? undefined : standing?.next;
  const others = othersIn(participants);
  return (
    <View style={styles.ready}>
      <ChatColumn role="region" aria-label="Conversation" takesFocus={putAway} style={styles.main}>
        <ChatHeader
          back={back}
          face={
            standing === undefined
              ? undefined
              : () => (
                  <View style={styles.cluster}>
                    <WorldCluster standing={standing} places={places} others={others} middle={MIDDLE} />
                  </View>
                )
          }
          name={title}
          opens="Open the thread card"
          onOpen={actions === undefined || wide ? undefined : () => setCard(true)}
          right={
            next === undefined ? undefined : (
              <NextPartButton episode={next} storage={scope.storage} onOpen={() => openPart(next)} />
            )
          }
        />
        {reel === undefined ? null : (
          <View style={styles.player}>
            <ThreadPlayer
              key={reel.assetId}
              scope={scope}
              episode={reel}
              paused={moment !== undefined || card || reporting !== undefined}
              positionRef={positionRef}
              onPlace={series ? reportPlace : undefined}
              onShareMoment={setMoment}
              onClose={() => {
                setWatching(undefined);
                setPutAway(true);
                // What they played now counts as opened: the worlds and the card say so.
                void controller.load();
              }}
            />
          </View>
        )}
        <ThreadMessages
          state={state}
          controller={controller}
          ownPersonId={ownPersonId}
          episodes={episodes}
          end={end}
          under={reel === undefined ? CHAT_HEADER_ROOM : 0}
          onOpenSnippet={(messageId) => router.push(snippetHref(thread, messageId))}
          branches={board.state.cards}
          openedBranches={board.state.opened}
          onOpenBranch={branches.openBranch}
          onContinueBranch={branches.scenarios.continueBranch}
          onRemoveBranch={branches.scenarios.removeBranch}
          onAsk={branches.scenarios.askFromMessage}
          onReply={reply.start}
          onReport={(message) =>
            setReporting({ kind: 'message', messageId: message.messageId, author: reported(message.author) })
          }
        />
        {openCall === undefined ? (
          barCall === undefined ? null : (
            <CallBar call={barCall} onOpen={() => setCallPart(barCall.part)} />
          )
        ) : (
          <CallCard
            key={`${String(openCall.part)}@${openCall.assetId}@${String(openCall.assetRevision)}`}
            call={openCall}
            notice={calls.state.notice?.part === openCall.part ? calls.state.notice.reason : undefined}
            locking={calls.state.locking === openCall.part}
            onLock={(option) => void calls.controller.lock(openCall, option)}
            onClose={() => setCallPart(undefined)}
          />
        )}
        {madeToOrder ? <AsksBar onAsk={branches.scenarios.askFromRoot} /> : null}
        <Composer
          name="the thread"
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
        {actions === undefined ? null : <ThreadCard {...actions} visible={card} onClose={() => setCard(false)} />}
        {moment === undefined ? null : (
          <ShareMomentSheet
            visible
            title={reel?.title ?? ''}
            durationMs={moment.document.durationMs}
            positionMs={moment.positionMs}
            currentPositionMs={() => positionRef.current?.capture()?.positionMs ?? moment.positionMs}
            threadName={title}
            onClose={() => setMoment(undefined)}
            onShare={(range, note) => {
              setMoment(undefined);
              end.follow();
              void controller.send(momentMessage(moment.document, range, note));
            }}
          />
        )}
        {madeToOrder ? (
          <BranchSheets
            scope={scope}
            thread={thread}
            scenarios={branches.scenarios}
            map={branches.map}
            suggestions={board.state.suggestions}
            navigate="push"
            onChosen={branches.scenarios.branchStarted}
            onOpenEpisode={last.select}
          />
        ) : null}
        <FeedbackSheet target={reporting} onClose={() => setReporting(undefined)} />
      </ChatColumn>
      {/* After the messages, so a resize across 1024 px adds or takes away only this: a playing Reel goes on. */}
      {wide && actions !== undefined ? <ThreadPanel {...actions} /> : null}
    </View>
  );
}

/** A Reel moment the person is about to share: the revision actually playing and where it was. */
interface ShareableMoment {
  readonly document: ReelDocument;
  readonly positionMs: number;
}

/** The snippet message for a chosen range of the exact Reel revision that is playing. */
function momentMessage(
  document: ReelDocument,
  range: { readonly startMs: number; readonly endMs: number },
  note: string,
): SendThreadBody {
  return {
    kind: 'snippet',
    target: { assetId: document.assetId, assetRevision: document.revision },
    anchor: { kind: 'reel_range', startMs: range.startMs, endMs: range.endMs },
    ...(note === '' ? {} : { note }),
  };
}

const styles = StyleSheet.create({
  ready: { flex: 1, flexDirection: 'row' },
  main: { flex: 1, minWidth: 0, minHeight: 0 },
  /** The name stands just under the worlds, and not over them as it does over a face. */
  cluster: { paddingBottom: 5 },
  /** Over the header's band, which is for the messages that fade under it. */
  player: { paddingTop: CHAT_HEADER_ROOM - spacing[1], zIndex: 6, pointerEvents: 'box-none' },
});
