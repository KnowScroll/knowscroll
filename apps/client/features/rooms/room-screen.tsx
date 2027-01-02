import { useRouter } from 'expo-router';
import { useContext, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { AccountScope, RoomController, RoomState } from '@knowscroll/client-core';
import type { RoomIdentity, RoomJoinBlock, RoomView } from '@knowscroll/contracts';
import { borderWidth, content, layout, radius, spacing } from '@knowscroll/design-tokens';
import { Banner, Button, IconButton, Skeleton, StateBlock, Tag, Text } from '@knowscroll/ui';
import { useDocumentTitle } from '../../platform/document-title';
import { useAccountScope } from '../../providers/account-scope';
import { useTalkListLook } from '../conversations/talk-list-look';
import { useStatusIcons } from '../shell/status-icons';
import { BandTag } from './identity/band-tag';
import { RoomBand } from './identity/room-band';
import { RoomEmblem } from './identity/room-emblem';
import { iconsOnBand } from './identity/room-ground';
import { MemberRoom } from './member-room';
import { isRoomId, type CurrentChannel } from './room-links';
import { Guidelines, WhoIsHere } from './room-parts';
import { EnsureRoom } from './room-workspace';
import { RoomWorkspaceContext } from './room-workspace-context';

type Preview = Extract<RoomView, { status: 'preview' }>;

/**
 * The header both the preview and the room's rail share (R01 "rhead"): the room's band, with its emblem, its name in the
 * kit's ink and whatever the caller stands on it. A room without a face keeps the dark space header.
 */
function RoomHeader({
  kicker,
  name,
  identity,
  onBack,
  children,
}: {
  /** The small line over the name: what kind of room it is. */
  readonly kicker: string;
  readonly name: string;
  readonly identity?: RoomIdentity | undefined;
  readonly onBack: () => void;
  readonly children?: ReactNode;
}) {
  useStatusIcons(iconsOnBand(identity));
  return (
    <RoomBand identity={identity} style={styles.header} testID="room-header">
      {(tone) => (
        <>
          <IconButton icon="back" label="Back" variant="onSpace" onPress={onBack} />
          <View style={styles.titleRow}>
            {identity === undefined ? null : <RoomEmblem kit={identity.kit} size={44} testID="room-emblem" />}
            <View style={styles.titleText}>
              <Text variant="monoXs" color={tone.inkSoft}>
                {kicker}
              </Text>
              <Text variant="displayL" color={tone.ink} heading={1}>
                {name}
              </Text>
            </View>
          </View>
          {children}
        </>
      )}
    </RoomBand>
  );
}

const BLOCKS: Record<RoomJoinBlock, { tag?: string; title: string; body: string; action?: 'friends' | 'talk' }> = {
  invite_only: {
    tag: 'Invite-only',
    title: 'This room is invite-only. Ask a member.',
    body: 'If a friend is in it, they can send you an invite from the room.',
    action: 'talk',
  },
  full: {
    tag: 'Full',
    title: 'This room is full',
    body: 'It already has as many people as it takes. You can join if someone leaves.',
  },
  profile_needed: {
    title: 'Choose a name first',
    body: 'Rooms show people by name. Pick a handle and a display name in Friends, then come back.',
    action: 'friends',
  },
  closed: { tag: 'Closed', title: 'This room is closed', body: 'It isn’t taking new people.' },
  removed: { title: 'You’re no longer a member', body: 'You were removed from this room.' },
};

/** R01 "Access required · paused": the honest reason a person cannot join yet, with the way forward if there is one. */
function JoinBlockCard({ reason }: { readonly reason: RoomJoinBlock }) {
  const router = useRouter();
  const block = BLOCKS[reason];
  return (
    <View style={styles.block} accessibilityLiveRegion="polite">
      {block.tag === undefined ? null : <Tag label={block.tag} />}
      <Text variant="ui">{block.title}</Text>
      <Text variant="bodyS" color={content.ink2}>
        {block.body}
      </Text>
      {block.action === undefined ? null : (
        <Button
          label={block.action === 'talk' ? 'Message a friend' : 'Open Friends'}
          size="sm"
          onPress={() => router.push(block.action === 'talk' ? '/conversations' : '/friends')}
        />
      )}
    </View>
  );
}

/** R01 "Room preview": who the room is for and who is here to help, before joining. Nothing counts people. */
export function PreviewBody({
  view,
  controller,
  state,
}: {
  readonly view: Preview;
  readonly controller: RoomController;
  readonly state: RoomState;
}) {
  return (
    <>
      <View style={styles.padded}>
        <Text variant="body">{view.room.description}</Text>
        {view.room.kind === 'private' ? (
          <Text variant="bodyS" color={content.ink2} testID="private-preview-line">
            {view.maker === undefined
              ? 'Only people the maker invites can join, and nobody here is an AI.'
              : `${view.maker.displayName} made this room. Only people they invite can join, and nobody here is an AI.`}
          </Text>
        ) : (
          <WhoIsHere inhabitants={view.inhabitants} />
        )}
        {view.pinned === undefined ? null : (
          <View style={styles.pinned}>
            <Text variant="monoXs" color={content.ink2}>
              Pinned question
            </Text>
            <Text variant="ui">{view.pinned}</Text>
          </View>
        )}
        {view.guidelines === undefined ? null : <Guidelines text={view.guidelines} />}
      </View>
      <View style={styles.footer}>
        {view.join.allowed ? (
          <>
            <Button
              label="Join room"
              variant="primary"
              fullWidth
              busy={state.working}
              busyLabel="Joining"
              onPress={() => void controller.join()}
              testID="join-room"
            />
            <Text variant="metaS" color={content.ink2} align="center">
              Joining doesn’t change your universe.
            </Text>
          </>
        ) : (
          <JoinBlockCard reason={view.join.reason} />
        )}
        {state.refused ? (
          <Banner kind="error" lead="Couldn’t join." message="The room has changed. Here is how it stands now." />
        ) : null}
      </View>
    </>
  );
}

/** One room as a full page: the preview for an outsider, the channel the address asked for (General by default) for a member. */
function RoomPage({ scope, channel }: { readonly scope: AccountScope; readonly channel: CurrentChannel }) {
  const router = useRouter();
  const { controller, state } = useContext(RoomWorkspaceContext)!;
  const view = state.view;
  const { icons } = useTalkListLook();
  // A room that is there has its band at the top, which sets them by its own colour.
  useStatusIcons(view === undefined ? icons : undefined);
  useDocumentTitle(view?.room.name ?? 'Room');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/conversations'));
  if (state.phase === 'loading')
    return (
      <View style={styles.padded}>
        <Skeleton rows={4} label="Loading room" />
      </View>
    );
  if (state.phase === 'failed')
    return (
      <StateBlock
        title="Can’t open this room"
        body="Check your connection and try again."
        actions={[{ label: 'Try again', onPress: () => void controller.load() }]}
      />
    );
  if (view === undefined)
    return (
      <StateBlock
        title="This room isn’t available"
        body="It may have closed, or the address may be wrong."
        actions={[
          {
            label: 'Back to Talk',
            role: 'link',
            href: '/conversations',
            onPress: () => router.replace('/conversations'),
          },
        ]}
      />
    );
  if (view.status === 'member')
    return (
      <>
        {state.offline ? (
          <View style={styles.padded}>
            <Banner kind="offline" lead="Offline." message="This may be out of date." />
          </View>
        ) : null}
        <MemberRoom scope={scope} view={view} channel={channel} onBack={back} />
      </>
    );
  return (
    <ScrollView contentContainerStyle={styles.scroll} testID="room-screen">
      <RoomHeader
        kicker={view.room.kind === 'private' ? 'Private room' : 'Cosmic room'}
        name={view.room.name}
        identity={view.room.identity}
        onBack={back}
      >
        <View style={styles.tags}>
          <BandTag label="Invite-only" />
          {view.invited ? <Tag variant="part" label="You’re invited" /> : null}
        </View>
      </RoomHeader>
      {state.offline ? (
        <View style={styles.padded}>
          <Banner kind="offline" lead="Offline." message="This may be out of date." />
        </View>
      ) : null}
      <PreviewBody view={view} controller={controller} state={state} />
    </ScrollView>
  );
}

/**
 * R01 and R02's room: a room is a station in the person's own geography with one identity. Outsiders see who it is for and who is
 * here to help, then join; a member lands in # general (`/rooms/<id>`) or in the channel the address names (`/rooms/<id>/feed`), with the
 * room's one list of channels and threads behind its title (Rooms v6). Nobody's activity is counted: joining never changes the universe.
 */
export function RoomScreen({
  roomId,
  channel = 'general',
}: {
  readonly roomId: string;
  /** The channel the address asked for: `/rooms/<id>/feed` is the room opened on its Feed. */
  readonly channel?: 'general' | 'feed';
}) {
  const { state, manager } = useAccountScope();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={[styles.screen, { paddingBottom: insets.bottom }]}
    >
      {!isRoomId(roomId) ? (
        <StateBlock title="This room isn’t available" body="Check the address and try again." />
      ) : state.status === 'signed_in' ? (
        <EnsureRoom key={roomId} scope={state.scope} roomId={roomId}>
          <RoomPage scope={state.scope} channel={{ kind: channel }} />
        </EnsureRoom>
      ) : state.status === 'unavailable' ? (
        <StateBlock
          title="Can’t reach your account"
          body="Reconnect to see this room."
          actions={[{ label: 'Reconnect', onPress: () => void manager.refresh() }]}
        />
      ) : (
        <StateBlock
          title="Sign in to see this room"
          actions={[
            {
              label: 'Sign in',
              variant: 'primary',
              role: 'link',
              href: '/welcome',
              onPress: () => router.navigate('/welcome'),
            },
          ]}
        />
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: content.paper },
  scroll: { flexGrow: 1 },
  header: {
    gap: spacing[2],
    paddingHorizontal: layout.gutter,
    paddingTop: spacing[12],
    paddingBottom: spacing[5],
    overflow: 'hidden',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  titleText: { flex: 1, gap: spacing['0.5'] },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  padded: {
    gap: spacing[4],
    padding: layout.gutter,
    width: '100%',
    maxWidth: layout.measureDesktop,
    alignSelf: 'center',
  },
  pinned: {
    gap: spacing[1],
    padding: spacing[3],
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    borderRadius: radius.card,
    backgroundColor: content.paper2,
  },
  footer: {
    gap: spacing[2],
    padding: layout.gutter,
    width: '100%',
    maxWidth: layout.measureDesktop,
    alignSelf: 'center',
  },
  block: {
    gap: spacing[2],
    padding: spacing[4],
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    borderRadius: radius.lg,
  },
});
