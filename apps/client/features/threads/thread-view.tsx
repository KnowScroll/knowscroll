import { useIsFocused, useRouter } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';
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
import { layout, spacing } from '@knowscroll/design-tokens';
import { ScreenReaderOnly, Skeleton, Text, useDisplay, type Spot } from '@knowscroll/ui';
import { closeThen } from '../../platform/close-then';
import { useToldToVoiceOver } from '../../platform/told-to-voice-over';
import { useMadeToOrder } from '../../providers/made-to-order';
import { ChatColumn } from '../conversations/chat-column';
import { CHAT_HEADER_ROOM, ChatHeader, type ChatHeaderProps } from '../conversations/chat-header';
import { Composer } from '../conversations/composer';
import { threadHasList } from '../conversations/talk-columns';
import { useDraft } from '../conversations/use-draft';
import { useFollowEnd } from '../conversations/use-follow-end';
import { useFriends } from '../conversations/use-friends';
import { useReply } from '../conversations/use-reply';
import { FeedbackSheet } from '../feedback/feedback-sheet';
import { AsksBar } from '../scenarios/asks-bar';
import { BranchSheets } from '../scenarios/branch-sheets';
import { useMarkHere } from '../scenarios/use-mark-here';
import { useScenarioBoard } from '../scenarios/use-scenarios';
import { useThreadBranches } from '../scenarios/use-thread-branches';
import { useOpenFound } from '../talk-search/use-open-found';
import { useStartSearch } from '../talk-search/use-start-search';
import { CallBar, CallCard } from './call-together';
import { InviteSheet } from './invite-sheet';
import { LiveLine, useMovedOn } from './live-line';
import { NextPartButton, PlayingPartButton } from './next-part-button';
import { useOwnPlace } from './own-place';
import { PartSheet } from './part-sheet';
import { ShareMomentSheet } from './share-moment-sheet';
import { ThreadCard, ThreadPanel } from './thread-card';
import { othersIn, type ThreadActions } from './thread-card-parts';
import { readInThreadHref, snippetHref } from './thread-links';
import { ThreadMessages } from './thread-messages';
import { ThreadPlayer } from './thread-player';
import { ThreadPlus } from './thread-plus';
import { useThreadCalls } from './use-thread-calls';
import { useThreadPlaces } from './use-thread-places';
import { useThreadPlayer } from './use-thread-player';
import { takeAskedReel } from './watch-next';
import { WorldCluster } from './world-cluster';

/** How wide your part is in the header. */
const MIDDLE = 54;

const draftKey = (threadId: string) => `thread.draft.${threadId}`;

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
 * the thread card behind the name. From 1024 px the card lies beside the messages. A part has a sheet of its own. A Reel
 * plays under the header once the person presses Watch; a Scroll is read on its own page.
 */
export function ThreadView({ scope, thread, controller, state, title, back, onLeft }: ThreadViewProps) {
  const router = useRouter();
  const { breakpoint, width } = useDisplay();
  const wide = breakpoint === 'desktop';
  useMarkHere(scope, thread.threadId);
  const { episodes, participants } = state;
  const series = state.sequence === 'series';
  // Where the people of a series are (D-065). This screen's player and the thread's reader are all that tell it of this person.
  const parties = useThreadPlaces(scope, thread);
  // What changed behind another screen is seen when this one is back in front, and is not said then.
  const front = useIsFocused();
  const [shownPlaces, setShownPlaces] = useState(parties.state.places);
  if (front && shownPlaces !== parties.state.places) setShownPlaces(parties.state.places);
  const places = front ? parties.state.places : shownPlaces;
  const moved = useMovedOn(places, front && parties.state.phase === 'ready');
  const ownPlace = places.find((place) => place.you);
  const known = threadStanding(episodes, ownPlace);
  // Until the places are read, the person's part is a guess: no button names one, and the header draws no worlds, which would
  // glide to the right ones as if the person had just moved.
  const guessed = series && parties.state.phase === 'loading';
  const standing = known !== undefined && guessed ? { ...known, next: undefined } : known;
  const reportPlace = useCallback(
    (part: number, at: 'on' | 'finished') => {
      void parties.controller.report(part, at);
    },
    [parties.controller],
  );
  /** The part opened last on this device, for the branch map (X04). */
  const last = useOwnPlace(scope, thread.threadId);
  const [draft, keepDraft] = useDraft(scope, draftKey(thread.threadId));
  const [card, setCard] = useState(false);
  // Beside the messages the card lies open already, so a window that grew that wide closes the sheet.
  if (wide && card) setCard(false);
  const player = useThreadPlayer();
  /** The sheet of one part. It keeps its part while it leaves. */
  const [sheet, setSheet] = useState<{ readonly open: boolean; readonly assetId: string }>();
  const [inviting, setInviting] = useState(false);
  const friends = useFriends(scope, inviting);
  /** Who was just invited, for a screen reader: the line in the conversation is not read out by itself. */
  const [invited, setInvited] = useState<string>();
  useToldToVoiceOver(invited);
  const plus = useRef<HostInstance>(null);
  const [menu, setMenu] = useState<{ readonly open: boolean; readonly from?: Spot }>({ open: false });
  const reply = useReply(state.messages);
  const [reporting, setReporting] = useState<FeedbackTarget>();
  // What if and Another perspective are a way into Scrolls made to order: every part of them is drawn, and read, only while the
  // API says those are on (D-436).
  const madeToOrder = useMadeToOrder();
  const board = useScenarioBoard(scope, thread, madeToOrder);
  const opening = useOpenFound({ ready: true, openAt: controller.openAt });
  const search = useStartSearch(scope, threadHasList(width));
  const end = useFollowEnd(
    [
      String(opening.waits),
      state.messages.length,
      state.invites.length,
      board.state.cards.length,
      answersKey(board.state.cards),
    ].join(':'),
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
    if (href === undefined) player.watch(episode.assetId);
    else router.push(href);
  };
  const reel = episodes.find((episode) => episode.assetId === player.reel?.assetId);
  // While a Reel is in the player the round button is for that. Once it has ended, or could not be opened, it is your next part.
  const next = standing?.next;
  const playing =
    reel === undefined || player.state === 'failed' || (player.state === 'ended' && next !== undefined && next !== reel)
      ? undefined
      : {
          episode: reel,
          playing: player.state === 'playing' || player.state === 'opening',
          onToggle: player.toggle,
        };
  /** The Reel a moment can be shared of at once. Any other part is opened first: it has a Share of its own. */
  const watching = player.opened && player.state !== 'failed' ? reel : undefined;
  const shareMoment = (episode: ThreadEpisode) => (episode === watching ? player.share() : openPart(episode));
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
          invites: state.invites,
          places,
          calls: calls.state.calls,
          muted: state.muted,
          player: playing,
          hiding: series
            ? {
                on: parties.state.hidden,
                busy: parties.state.saving || parties.state.phase !== 'ready',
                onChange: (hidden) => void parties.controller.setHidden(hidden),
              }
            : undefined,
          onOpen: openPart,
          onPart: ({ assetId }) => setSheet({ open: true, assetId }),
          onCall: setCallPart,
          onMap: madeToOrder && branches.mapOffered ? branches.map.show : undefined,
          onMute: (muted) => void controller.mute(muted),
          onSearch: () => {
            setCard(false);
            search(thread.threadId);
          },
          onInvite: () => {
            // So the same words are said again for the same friend.
            setInvited(undefined);
            setInviting(true);
          },
          onLeave: () => {
            setCard(false);
            void controller.leave().then((left) => left && onLeft());
          },
          onReport: (person) => setReporting({ kind: 'person', person: reported(person) }),
        };
  // "Watch Part 3" was pressed at the end of a Scroll that was read over this thread.
  const takeAsked = useEffectEvent(() => {
    const asked = takeAskedReel(thread.threadId);
    if (episodes.some(({ assetId, kind }) => assetId === asked && kind === 'reel')) player.watch(asked!);
  });
  useEffect(() => {
    if (front) takeAsked();
  }, [front]);
  const others = othersIn(participants);
  const sheetPart = episodes.find((episode) => episode.assetId === sheet?.assetId);
  const momentPart = standing?.here.state === 'unavailable' ? undefined : standing?.here;
  const canCall = calls.state.calls.some(({ stage }) => stage === 'open');
  const sheets = card || inviting || reporting !== undefined || player.moment !== undefined || sheet?.open === true;
  return (
    <View style={styles.ready}>
      <ChatColumn role="region" aria-label="Conversation" takesFocus={player.putAway} style={styles.main}>
        <ChatHeader
          back={back}
          face={
            standing === undefined || guessed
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
            playing !== undefined ? (
              <PlayingPartButton {...playing} />
            ) : next === undefined ? undefined : (
              <NextPartButton episode={next} storage={scope.storage} onOpen={() => openPart(next)} />
            )
          }
        />
        {reel === undefined ? null : (
          <View style={styles.player}>
            <ThreadPlayer
              key={`${reel.assetId}:${String(player.reel?.time)}`}
              scope={scope}
              episode={reel}
              paused={sheets}
              positionRef={player.positionRef}
              controlsRef={player.controlsRef}
              onState={player.onState}
              onPlace={series ? reportPlace : undefined}
              onOpened={player.onOpened}
              onShareMoment={player.share}
              onClose={() => {
                player.onClose();
                // What they played now counts as opened: the worlds and the card say so.
                void controller.load();
              }}
            />
          </View>
        )}
        {/* Under the header, or under the player. It takes no room: what it says is over the messages for a moment. */}
        <View style={styles.live}>
          <LiveLine moved={moved} top={reel === undefined ? CHAT_HEADER_ROOM + spacing['1.5'] : spacing[2]} />
        </View>
        {opening.waits ? (
          <View style={styles.waits}>
            <Skeleton rows={4} label="Loading thread" />
          </View>
        ) : (
          <ThreadMessages
            state={state}
            controller={controller}
            ownPersonId={ownPersonId}
            episodes={episodes}
            end={end}
            opening={opening}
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
        )}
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
          plusName="Call it or share a moment"
          plusPlace={plus}
          plusOpen={menu.open}
          onPlus={
            momentPart === undefined && reel === undefined && !canCall
              ? undefined
              : () => plus.current?.measureInWindow((x, y, size) => setMenu({ open: true, from: { x, y, size } }))
          }
          onSend={(text) => {
            keepDraft('');
            end.follow();
            void controller.send({ kind: 'text', text }, reply.messageId);
            reply.clear();
          }}
        />
        {actions === undefined ? null : <ThreadCard {...actions} visible={card} onClose={() => setCard(false)} />}
        <ThreadPlus
          visible={menu.open}
          from={menu.from}
          calls={calls.state.calls}
          part={momentPart}
          playing={watching}
          onClose={() => setMenu({ ...menu, open: false })}
          onCall={setCallPart}
          onMoment={shareMoment}
        />
        <InviteSheet
          visible={inviting}
          title={title}
          friends={friends}
          participants={participants}
          onInvite={controller.invite}
          onInvited={({ displayName }) => {
            setInvited(`${displayName} is invited.`);
            end.follow();
          }}
          onNoFriends={() =>
            closeThen(
              () => setInviting(false),
              () => router.push('/friends'),
            )
          }
          onClose={() => setInviting(false)}
        />
        <ScreenReaderOnly>
          <View role="status" accessibilityLiveRegion="polite">
            <Text variant="meta">{invited ?? ''}</Text>
          </View>
        </ScreenReaderOnly>
        {sheetPart === undefined || standing === undefined ? null : (
          <PartSheet
            visible={sheet?.open === true}
            episode={sheetPart}
            total={episodes.length}
            standing={standing}
            places={places}
            others={others}
            playing={sheetPart === watching}
            call={calls.state.calls.find(({ part }) => part === sheetPart.part)}
            hrefOf={hrefOf}
            onClose={() => setSheet({ open: false, assetId: sheetPart.assetId })}
            onOpen={openPart}
            onMoment={shareMoment}
            onCall={setCallPart}
          />
        )}
        {player.moment === undefined ? null : (
          <ShareMomentSheet
            visible
            title={reel?.title ?? ''}
            durationMs={player.moment.document.durationMs}
            positionMs={player.moment.positionMs}
            currentPositionMs={() => player.positionMs() ?? player.moment?.positionMs ?? 0}
            threadName={title}
            onClose={player.shared}
            onShare={(range, note) => {
              player.shared();
              end.follow();
              if (player.moment !== undefined) void controller.send(momentMessage(player.moment.document, range, note));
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
      {wide && actions !== undefined ? <ThreadPanel key={guessed ? 'guessed' : 'known'} {...actions} /> : null}
    </View>
  );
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
  /** Until the message that a search found is there. */
  waits: { flex: 1, paddingTop: CHAT_HEADER_ROOM + spacing[6], paddingHorizontal: layout.gutter },
  /** The name stands just under the worlds, and not over them as it does over a face. */
  cluster: { paddingBottom: 5 },
  /** Over the header's band, which is for the messages that fade under it. */
  player: { paddingTop: CHAT_HEADER_ROOM - spacing[1], zIndex: 6, pointerEvents: 'box-none' },
  live: { zIndex: 6, pointerEvents: 'none' },
});
