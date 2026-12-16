import { useRouter } from 'expo-router';
import { useCallback, useContext, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import {
  questionsChip,
  quietPill,
  RESIDENTS_RESTING_LINE,
  ROOM_RESTING_LINE,
  roomOpenedLine,
  type AccountScope,
  type RoomController,
  type RoomState,
} from '@knowscroll/client-core';
import type { RoomView } from '@knowscroll/contracts';
import { content, layout, spacing } from '@knowscroll/design-tokens';
import { BottomSheet, Button, Text } from '@knowscroll/ui';
import { afterPendingBack } from '../../platform/after-pending-back';
import { closeThen } from '../../platform/close-then';
import { ChatColumn } from '../conversations/chat-column';
import { AiNoticeCard } from './ai-notice';
import { AwayCard } from './away-card';
import { ChannelList } from './channel-list';
import { OpenDiscussion } from './discussion-screen';
import { RoomFeedPanel } from './feed-screen';
import { RoomGround, useGroundInk } from './identity/room-ground';
import { PeoplePanel } from './people-panel';
import { PlusMenu } from './plus-menu';
import { QuestionReplyCard } from './quiet-cards';
import { QuestionsSheet } from './questions-sheet';
import { ChannelHeader, DesktopChannelHead } from './room-header';
import { discussionHref, type CurrentChannel } from './room-links';
import { RoomMenu } from './room-menu';
import { RoomWorkspaceContext } from './room-workspace-context';
import { ShareIntoRoomSheet } from './share-into-room-sheet';
import { StartTopicSheet } from './start-topic-sheet';
import { useNow } from './use-now';
import { useQuietRoom } from './use-quiet-room';
import { useRoomNavigation } from './use-room-navigation';
import { useRoomWatch } from './use-watch';
import { WatchSheet } from './watch-sheet';
import { WatchStage } from './watch-stage';

type Member = Extract<RoomView, { status: 'member' }>;

/** The most a mark can say: "up to the newest". The server never lets a mark pass what exists. */
const NEWEST = Number.MAX_SAFE_INTEGER;

/**
 * When nothing has been said for a while the room says so, with when a person last wrote (D-243), and offers to leave a question for
 * the next person; when questions wait for a person it says how many. Shown only then: a room that is talking has nothing to add here.
 * Never "online" and never a count of people.
 */
function QuietLine({ view, onQuestions }: { readonly view: Member; readonly onQuestions: () => void }) {
  const now = useNow(30_000);
  const pill = quietPill(view.lastMessageAt, now);
  const waiting = questionsChip(view.questions);
  const ink = useGroundInk(content.ink2);
  if (pill === undefined && waiting === undefined) return null;
  return (
    <View style={styles.quiet} testID="quiet-line">
      {pill === undefined ? null : (
        <View accessibilityLiveRegion="polite" testID="quiet-pill">
          <Text variant="monoXs" color={ink}>
            {pill}
          </Text>
        </View>
      )}
      {view.canPost || waiting !== undefined ? (
        <Button
          label={waiting === undefined ? 'Leave a question' : waiting.detail}
          size="sm"
          onPress={onQuestions}
          testID="quiet-questions"
        />
      ) : null}
    </View>
  );
}

/** One quiet line under the header when the room's residents have spent the day's budget and speak unprompted nowhere until it is over. */
function RestingLine() {
  const ink = useGroundInk(content.ink2);
  return (
    <View style={styles.firstLine} accessibilityLiveRegion="polite" testID="residents-resting">
      <Text variant="monoXs" color={ink} align="center">
        {RESIDENTS_RESTING_LINE}
      </Text>
    </View>
  );
}

/**
 * The first line of a private room's General (V6_P10): whose room it is, and that nobody can join without an invitation. It comes from
 * the room itself, so it is there the first time and every time, and nobody writes it.
 */
function PrivateFirstLine({ maker }: { readonly maker: NonNullable<Member['maker']> }) {
  const ink = useGroundInk(content.ink2);
  return (
    <View style={styles.firstLine} testID="private-first-line">
      <Text variant="monoXs" color={ink} align="center">
        {`${maker.displayName} made this room · invite only`}
      </Text>
    </View>
  );
}

/**
 * The first line of an engine room's General (V6_P03): how many readers the room was made for. It comes from the room itself, so it is
 * there the first time and every time. It says nothing of who they are or why they were matched.
 */
function EngineFirstLine({ words }: { readonly words: string }) {
  const ink = useGroundInk(content.ink2);
  return (
    <View style={styles.firstLine} testID="engine-first-line">
      <Text variant="monoXs" color={ink} align="center">
        {words}
      </Text>
    </View>
  );
}

/** What a resting engine room says: it can be read, and a member's message wakes it. The composer stays. */
function EngineRestingLine() {
  const ink = useGroundInk(content.ink2);
  return (
    <View style={styles.firstLine} accessibilityLiveRegion="polite" testID="resting-line">
      <Text variant="monoXs" color={ink} align="center">
        {ROOM_RESTING_LINE}
      </Text>
    </View>
  );
}

/**
 * # general: the room's place to talk. Above its messages stand what the room has to say first: a Watch together stage while a Reel is
 * on, the AI notice until it has been read, the "while you were away" card, and the answer to a question the person left. A quiet room
 * says so under them. Everything is optional and each part goes when it has nothing to say.
 */
export function GeneralStage({
  scope,
  view,
  controller,
  state,
  staging,
  onStaging,
  onPlus,
}: {
  readonly scope: AccountScope;
  readonly view: Member;
  readonly controller: RoomController;
  readonly state: RoomState;
  /** The Watch together sheet is open (the list's Watch row opens it). */
  readonly staging: boolean;
  readonly onStaging: (open: boolean) => void;
  readonly onPlus?: (() => void) | undefined;
}) {
  const roomId = view.room.roomId;
  const quiet = useQuietRoom(roomId);
  // Watch together is read while the room says a Reel can be watched or one is on.
  const { controller: watchController, state: watchState } = useRoomWatch(scope, roomId, view.watch !== undefined);
  const watching = watchState.view?.session;
  // A room with no AI (a private room: the view carries no limits) has no AI notice and no quiet-room prompts, which are for residents.
  const hasAi = view.limits !== undefined;
  // A resting engine room has no resident awake and nothing quiet to remark on: it says it rests, and a message wakes it.
  const resting = view.room.kind === 'engine' && view.room.status === 'resting';
  const openedLine = view.room.kind === 'engine' ? roomOpenedLine(view.madeFor) : undefined;
  // A session that begins while the sheet is open is on the stage itself now: the sheet has nothing left to say, and does not come back
  // when the session is over. The sheet's state belongs to the room's layout, so it is closed in an effect, never while rendering.
  const onStage = watching !== undefined;
  useEffect(() => {
    if (onStage) onStaging(false);
  }, [onStage, onStaging]);
  useEffect(() => {
    if (staging) void watchController.load();
  }, [staging, watchController]);
  return (
    <View style={styles.stage}>
      {watching === undefined ? null : (
        <WatchStage scope={scope} session={watching} state={watchState} controller={watchController} />
      )}
      {hasAi && view.you.noticeSeenAt === undefined ? (
        <AiNoticeCard
          busy={state.working}
          welcome={view.welcome}
          onAcknowledge={() => void controller.setPreferences({ noticeSeen: true })}
        />
      ) : null}
      {view.away === undefined ? null : (
        <AwayCard
          away={view.away}
          now={new Date()}
          busy={state.working}
          onDismiss={() => void controller.dismissAway()}
        />
      )}
      {(view.questions?.replies ?? []).map((reply) => (
        <QuestionReplyCard
          key={reply.discussionId}
          reply={reply}
          busy={state.working}
          onRead={() =>
            void controller
              .setQuestionNotice(reply.discussionId, { noticed: true })
              .then(() => quiet.openQuestion(reply.discussionId))
          }
          onDismiss={() => void controller.setQuestionNotice(reply.discussionId, { noticed: true })}
        />
      ))}
      {openedLine === undefined ? null : <EngineFirstLine words={openedLine} />}
      {resting ? <EngineRestingLine /> : null}
      {hasAi && !resting && view.residentsResting === true ? <RestingLine /> : null}
      {hasAi && !resting ? <QuietLine view={view} onQuestions={() => quiet.questions.setOpen(true)} /> : null}
      {view.room.kind === 'private' && view.maker !== undefined ? <PrivateFirstLine maker={view.maker} /> : null}
      <OpenDiscussion
        key={view.general.discussionId}
        scope={scope}
        roomId={roomId}
        discussionId={view.general.discussionId}
        header={null}
        topics={view.discussions}
        channelName="# general"
        onPlus={onPlus}
      />
      <QuestionsSheet
        scope={scope}
        view={view}
        controller={controller}
        state={state}
        visible={quiet.questions.open}
        onClose={() => quiet.questions.setOpen(false)}
        onOpen={quiet.openQuestion}
      />
      <WatchSheet
        visible={staging && watching === undefined}
        state={watchState}
        controller={watchController}
        onClose={() => onStaging(false)}
      />
    </View>
  );
}

/**
 * The Feed as a channel. Showing it moves the person's mark on its newest post, so the Feed's dot goes; a reply under a post that
 * comes while they look brings the dot back and the mark moves again.
 */
function FeedChannel({ scope, roomId }: { readonly scope: AccountScope; readonly roomId: string }) {
  const workspace = useContext(RoomWorkspaceContext);
  const feed = workspace?.channels.state.view?.channels.find((row) => row.kind === 'feed');
  const markRead = workspace?.channels.controller.markRead;
  const feedId = feed?.discussionId;
  const isNew = feed?.isNew;
  useFocusEffect(
    useCallback(() => {
      if (feedId !== undefined) void markRead?.(feedId, NEWEST);
      // A reply under the post that brings the dot back (`isNew`) marks it again.
      // eslint-disable-next-line react-hooks/exhaustive-deps -- `isNew` is a trigger, not a value read here
    }, [markRead, feedId, isNew]),
  );
  return <RoomFeedPanel scope={scope} roomId={roomId} />;
}

/** What a channel is called in the header and the pane's head, and whether it is a # channel. */
function channelTitle(view: Member, channel: CurrentChannel): { name: string; hash: boolean } {
  if (channel.kind === 'general') return { name: 'general', hash: true };
  if (channel.kind === 'feed') return { name: 'Feed', hash: false };
  const found = view.discussions.find((entry) => entry.discussionId === channel.discussionId);
  return { name: found?.title ?? 'Channel', hash: true };
}

/**
 * A member's room: the header, the channel they are in, and the sheets that go with it (the list, the people, the "+", the room
 * menu, sharing and a new thread). On a desktop the list and the people are the panes beside it and this draws only the channel
 * under its own head. The channel is General, the Feed or a topic the maker pinned; a thread opens as its own page.
 */
export function MemberRoom({
  scope,
  view,
  channel,
  onBack,
}: {
  readonly scope: AccountScope;
  readonly view: Member;
  readonly channel: CurrentChannel;
  readonly onBack: () => void;
}) {
  const router = useRouter();
  const workspace = useContext(RoomWorkspaceContext)!;
  const { controller, state, panes, channels, members, watchSheet } = workspace;
  const roomId = view.room.roomId;
  const navigation = useRoomNavigation(roomId, channel);
  const [list, setList] = useState(false);
  const [people, setPeople] = useState(false);
  const [plus, setPlus] = useState(false);
  const [menu, setMenu] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [starting, setStarting] = useState(false);
  const title = channelTitle(view, channel);
  const closeList = () => setList(false);
  const plusHandlers = view.canPost ? () => setPlus(true) : undefined;
  return (
    <ChatColumn style={styles.stage} testID="room-screen">
      {panes ? (
        <DesktopChannelHead channel={title} onMenu={() => setMenu(true)} />
      ) : (
        <ChannelHeader
          view={view}
          channel={title}
          onBack={onBack}
          onList={() => setList(true)}
          onPeople={() => setPeople(true)}
        />
      )}
      <RoomGround testID="room-ground" style={styles.stage}>
        {channel.kind === 'general' ? (
          <GeneralStage
            scope={scope}
            view={view}
            controller={controller}
            state={state}
            staging={watchSheet.open}
            onStaging={watchSheet.setOpen}
            onPlus={plusHandlers}
          />
        ) : channel.kind === 'feed' ? (
          <FeedChannel scope={scope} roomId={roomId} />
        ) : (
          <OpenDiscussion
            key={channel.discussionId}
            scope={scope}
            roomId={roomId}
            discussionId={channel.discussionId}
            header={null}
            topics={view.discussions}
            channelName={`# ${title.name}`}
            onPlus={plusHandlers}
          />
        )}
      </RoomGround>
      {panes ? null : (
        <>
          <BottomSheet visible={list} title="Channels and threads" onClose={closeList} testID="channel-sheet" fit>
            <ScrollView style={styles.sheetScroll}>
              <ChannelList
                view={view}
                channels={channels.state}
                current={channel}
                onOpen={(row) => navigation.openRow(row, closeList)}
                onWatch={() => {
                  // A session that is on is on General's stage; with none on, the row offers a Reel there.
                  if (channels.state.view?.watch === undefined) watchSheet.setOpen(true);
                  navigation.openGeneral(closeList);
                }}
                onAllThreads={() => navigation.openAllThreads(closeList)}
                onRoomMenu={() => closeThen(closeList, () => setMenu(true))}
              />
            </ScrollView>
          </BottomSheet>
          <BottomSheet visible={people} title="In the room" onClose={() => setPeople(false)} testID="people-sheet" fit>
            <ScrollView style={styles.sheetScroll}>
              <PeoplePanel
                members={members.state}
                identity={view.room.identity}
                addFriendScope={view.room.kind === 'engine' ? scope : undefined}
              />
            </ScrollView>
          </BottomSheet>
        </>
      )}
      <PlusMenu
        visible={plus}
        onClose={() => setPlus(false)}
        onShare={() =>
          closeThen(
            () => setPlus(false),
            () => setSharing(true),
          )
        }
        onNewThread={() =>
          closeThen(
            () => setPlus(false),
            () => setStarting(true),
          )
        }
      />
      <RoomMenu
        scope={scope}
        view={view}
        controller={controller}
        state={state}
        members={members}
        visible={menu}
        onClose={() => setMenu(false)}
      />
      <ShareIntoRoomSheet
        scope={scope}
        visible={sharing}
        working={state.working}
        onClose={() => setSharing(false)}
        onStart={(start) =>
          void controller.startDiscussion(start).then((discussionId) => {
            if (discussionId === undefined) return;
            // The sheet's close is a Back on the web; navigate once it has landed, or it would undo the push.
            setSharing(false);
            afterPendingBack(() => router.push(discussionHref(roomId, discussionId)));
          })
        }
      />
      <StartTopicSheet
        visible={starting}
        suggestedTitle=""
        working={state.working}
        onClose={() => setStarting(false)}
        onStart={(topic, tag, debate) =>
          void controller
            .startDiscussion({
              kind: 'topic',
              title: topic,
              ...(tag === undefined ? {} : { tag }),
              ...(debate === undefined ? {} : { debate }),
            })
            .then((discussionId) => {
              if (discussionId === undefined) return;
              setStarting(false);
              afterPendingBack(() => router.push(discussionHref(roomId, discussionId)));
            })
        }
      />
    </ChatColumn>
  );
}

const styles = StyleSheet.create({
  stage: { flex: 1 },
  // A sheet that must fit the window gives way here, so the title and Close stay in view (`BottomSheet fit`).
  sheetScroll: { flexShrink: 1, minHeight: 0 },
  firstLine: { paddingHorizontal: layout.gutter, paddingVertical: spacing[2], alignItems: 'center' },
  quiet: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing[2],
    paddingHorizontal: layout.gutter,
    paddingVertical: spacing[2],
  },
});
