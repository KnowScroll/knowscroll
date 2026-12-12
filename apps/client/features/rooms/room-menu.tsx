import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { notifyWords, type AccountScope, type RoomController, type RoomState } from '@knowscroll/client-core';
import type { RoomAiLevel, RoomView } from '@knowscroll/contracts';
import { borderWidth, content, spacing, status } from '@knowscroll/design-tokens';
import { Banner, BottomSheet, Button, Icon, Text } from '@knowscroll/ui';
import { closeThen } from '../../platform/close-then';
import { AiHere } from './ai-here';
import { MatchNotifySwitch } from './match-notify-switch';
import { NotifyChoices } from './notify-sheet';
import { InvitePage, MembersPage, NameAndLookPage } from './private-room-pages';
import { discussionHref } from './room-links';
import { ModeratorTools, RULE_WORDS, WhoIsHere } from './room-parts';
import type { RoomWorkspaceValue } from './room-workspace-context';
import { SkyContent } from './sky-content';
import { TopicsList } from './topics-list';

type Member = Extract<RoomView, { status: 'member' }>;
type Page =
  | 'root'
  | 'leave-last'
  | 'about'
  | 'ai'
  | 'notify'
  | 'pins'
  | 'sky'
  | 'moderation'
  | 'invite'
  | 'members'
  | 'name-look'
  | 'delete';

const LEVEL_WORDS: Record<RoomAiLevel, string> = { lively: 'Lively', quieter: 'Quieter', off: 'Off' };

function MenuRow({
  label,
  hint,
  value,
  danger = false,
  onPress,
  testID,
}: {
  readonly label: string;
  /** A small line under the label that says what the row does. */
  readonly hint?: string;
  readonly value?: string;
  /** A row that does something that cannot be undone, drawn in the danger colour. */
  readonly danger?: boolean;
  readonly onPress?: () => void;
  readonly testID?: string;
}) {
  const inner = (
    <>
      <View style={styles.rowWords}>
        <Text variant="ui" color={danger ? status.danger.foreground : content.ink}>
          {label}
        </Text>
        {hint === undefined ? null : (
          <Text variant="metaS" color={content.ink2}>
            {hint}
          </Text>
        )}
      </View>
      <View style={styles.rowEnd}>
        {value === undefined ? null : (
          <Text variant="meta" color={content.ink2}>
            {value}
          </Text>
        )}
        {onPress === undefined ? null : <Icon name="forward" size={16} color={content.ink2} />}
      </View>
    </>
  );
  return onPress === undefined ? (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={value === undefined ? label : `${label}, ${value}`}
      testID={testID}
    >
      {inner}
    </View>
  ) : (
    <Pressable role="button" onPress={onPress} style={styles.row} testID={testID}>
      {inner}
    </Pressable>
  );
}

function PageFrame({
  title,
  onBack,
  children,
}: {
  readonly title: string;
  readonly onBack: () => void;
  readonly children: ReactNode;
}) {
  return (
    <View style={styles.page}>
      <Pressable role="button" accessibilityLabel="Back to the room menu" onPress={onBack} style={styles.back}>
        <Icon name="back" size={18} color={content.ink} />
        <Text variant="ui">{title}</Text>
      </Pressable>
      {children}
    </View>
  );
}

/**
 * The maker's last word before a room goes (V6_P12 "Only you, as its maker"): what is lost is said plainly, and nothing happens until
 * the person says so. The room disappears for everyone at once; it is not read again, because it is gone.
 */
function DeleteRoomPage({
  name,
  controller,
  onDeleted,
  onKeep,
}: {
  readonly name: string;
  readonly controller: RoomController;
  readonly onDeleted: () => void;
  readonly onKeep: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState(false);
  const remove = async () => {
    setDeleting(true);
    setFailed(false);
    const done = await controller.deleteRoom();
    setDeleting(false);
    if (done) onDeleted();
    else setFailed(true);
  };
  return (
    <View style={styles.page} testID="delete-room-page">
      <Text variant="bodyS">{`Delete ${name}? Its messages go for everyone. This can’t be undone.`}</Text>
      {failed ? (
        <Banner kind="error" lead="Couldn’t delete the room." message="Nothing was deleted. Try again." />
      ) : null}
      <Button
        label="Delete room"
        variant="danger"
        busy={deleting}
        busyLabel="Deleting"
        onPress={() => void remove()}
        testID="delete-room-confirm"
      />
      <Button label="Keep the room" variant="ghost" disabled={deleting} onPress={onKeep} />
    </View>
  );
}

/** "Private · 3 members · you made it", or "· made by Mira" for another member: the line a private room's menu opens with (V6_P12). */
function privateLine(view: Member): string {
  const members = `${String(view.memberTotal)} ${view.memberTotal === 1 ? 'member' : 'members'}`;
  const whose =
    view.you.isMaker === true
      ? 'you made it'
      : view.maker === undefined
        ? undefined
        : `made by ${view.maker.displayName}`;
  return ['Private', members, whose].filter((part) => part !== undefined).join(' · ');
}

/**
 * The room menu (V5_P12): About and guidelines, AI here (only in a room that has residents), Pins, Room sky, Notifications, a moderator's
 * tools and Leave. A private room's menu is its own (V6_P12): the maker has Invite friends, Members, Name and look, Pins,
 * Notifications and Leave; another member has Invite friends (while the maker allows it), Members, Pins, Notifications and Leave.
 * A private room has no residents, no sky and no written guidelines, so none of those rows is there. It opens from the room's list, or from a desktop's channel head. It is where the AI notice lives for good after it was
 * shown once, and where the member's own AI level, keep-out choice and notification choice (V6_P08) are changed. Sharing into the room is
 * the "+" in the message box, so it is not here.
 */
export function RoomMenu({
  scope,
  view,
  controller,
  state,
  members,
  visible,
  onClose,
}: {
  readonly scope: AccountScope;
  readonly view: Member;
  readonly controller: RoomController;
  readonly state: RoomState;
  /** The room's people, read by the layout: the Members page lists them. */
  readonly members: RoomWorkspaceValue['members'];
  readonly visible: boolean;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const [page, setPage] = useState<Page>('root');
  const close = () => {
    setPage('root');
    onClose();
  };
  const pinned = view.discussions.filter((item) => item.pinned).length;
  const moderator = view.role === 'moderator';
  const privateRoom = view.room.kind === 'private';
  const maker = view.you.isMaker === true;
  return (
    // `fit` on the sky page: it scrolls under the room's name and Close, as the sky sheet does.
    <BottomSheet visible={visible} title={view.room.name} onClose={close} testID="room-menu" fit={page === 'sky'}>
      {page === 'root' && privateRoom ? (
        <View style={styles.list}>
          <Text variant="meta" color={content.ink2} testID="menu-private-line">
            {privateLine(view)}
          </Text>
          {maker || view.invitesOpen === true ? (
            <MenuRow
              label="Invite friends"
              hint="Pick friends or copy the link"
              onPress={() => setPage('invite')}
              testID="menu-invite"
            />
          ) : null}
          <MenuRow
            label="Members"
            hint={maker ? 'See everyone, remove someone' : 'See everyone'}
            value={String(view.memberTotal)}
            onPress={() => setPage('members')}
            testID="menu-members"
          />
          {maker ? (
            <MenuRow label="Name and look" onPress={() => setPage('name-look')} testID="menu-name-look" />
          ) : null}
          <MenuRow label="Pins" value={String(pinned)} onPress={() => setPage('pins')} testID="menu-pins" />
          <MenuRow
            label="Notifications"
            value={notifyWords(view.you.notify)}
            onPress={() => setPage('notify')}
            testID="menu-notify"
          />
          <Button
            label="Leave room"
            variant="ghost"
            size="sm"
            busy={state.working}
            onPress={() => {
              // The last person to leave deletes the room, so they are asked first; anyone else leaves at once.
              if (view.memberTotal <= 1) return setPage('leave-last');
              close();
              void controller.leave();
            }}
            testID="leave-room"
          />
          {maker ? (
            <MenuRow
              label="Delete room"
              hint="Only you, as its maker"
              danger
              onPress={() => setPage('delete')}
              testID="menu-delete"
            />
          ) : null}
        </View>
      ) : page === 'delete' ? (
        <PageFrame title="Delete room" onBack={() => setPage('root')}>
          <DeleteRoomPage
            name={view.room.name}
            controller={controller}
            onDeleted={() => {
              close();
              router.replace('/conversations');
            }}
            onKeep={() => setPage('root')}
          />
        </PageFrame>
      ) : page === 'leave-last' ? (
        <PageFrame title="Leave room" onBack={() => setPage('root')}>
          <Text variant="bodyS">You’re the last one here. Leaving deletes the room and its messages.</Text>
          <Button
            label="Delete the room"
            variant="primary"
            busy={state.working}
            onPress={() => {
              close();
              void controller.leave();
            }}
            testID="leave-room-confirm"
          />
          <Button label="Stay" variant="ghost" onPress={() => setPage('root')} />
        </PageFrame>
      ) : page === 'root' ? (
        <View style={styles.list}>
          <Text variant="meta" color={content.ink2}>
            {RULE_WORDS[view.room.joinRule]}
          </Text>
          <MenuRow label="About and guidelines" onPress={() => setPage('about')} testID="menu-about" />
          {view.inhabitants.length === 0 ? null : (
            <MenuRow
              label="AI here"
              value={LEVEL_WORDS[view.you.aiLevel]}
              onPress={() => setPage('ai')}
              testID="menu-ai"
            />
          )}
          <MenuRow label="Pins" value={String(pinned)} onPress={() => setPage('pins')} testID="menu-pins" />
          <MenuRow
            label="Room sky"
            value={`${String(view.sky.lit)} of ${String(view.sky.of)}`}
            onPress={() => setPage('sky')}
            testID="menu-sky"
          />
          <MenuRow
            label="Notifications"
            value={notifyWords(view.you.notify)}
            onPress={() => setPage('notify')}
            testID="menu-notify"
          />
          {moderator ? (
            <MenuRow label="Moderation" onPress={() => setPage('moderation')} testID="menu-moderation" />
          ) : null}
          <Button
            label="Leave room"
            variant="ghost"
            size="sm"
            busy={state.working}
            onPress={() => {
              close();
              void controller.leave();
            }}
            testID="leave-room"
          />
        </View>
      ) : page === 'invite' ? (
        <PageFrame title="Invite friends" onBack={() => setPage('root')}>
          <InvitePage scope={scope} view={view} controller={controller} members={members} />
        </PageFrame>
      ) : page === 'members' ? (
        <PageFrame title="Members" onBack={() => setPage('root')}>
          <MembersPage view={view} controller={controller} members={members} />
        </PageFrame>
      ) : page === 'name-look' ? (
        <PageFrame title="Name and look" onBack={() => setPage('root')}>
          <NameAndLookPage view={view} controller={controller} state={state} onDone={() => setPage('root')} />
        </PageFrame>
      ) : page === 'about' ? (
        <PageFrame title="About and guidelines" onBack={() => setPage('root')}>
          <Text variant="bodyS" color={content.ink2}>
            {view.room.description}
          </Text>
          <WhoIsHere hasModerator={view.hasModerator} inhabitants={view.inhabitants} />
          <Text variant="ui">Guidelines</Text>
          <Text variant="bodyS" color={content.ink2}>
            {view.guidelines ?? 'This room has no written guidelines.'}
          </Text>
        </PageFrame>
      ) : page === 'ai' ? (
        <PageFrame title="AI here" onBack={() => setPage('root')}>
          <AiHere
            you={view.you}
            working={state.working}
            limits={view.limits}
            onChange={(change) => void controller.setPreferences(change)}
          />
        </PageFrame>
      ) : page === 'notify' ? (
        <PageFrame title="Notifications" onBack={() => setPage('root')}>
          <NotifyChoices
            roomName={view.room.name}
            notify={view.you.notify}
            working={state.working}
            onChoose={(notify) => controller.setPreferences({ notify })}
            onDone={() => setPage('root')}
            footer={<MatchNotifySwitch scope={scope} />}
          />
        </PageFrame>
      ) : page === 'pins' ? (
        <PageFrame title="Pins" onBack={() => setPage('root')}>
          <TopicsList scope={scope} view={view} controller={controller} state={state} pinnedOnly closeSheet={close} />
        </PageFrame>
      ) : page === 'sky' ? (
        <PageFrame title="Room sky" onBack={() => setPage('root')}>
          <SkyContent
            scope={scope}
            roomId={view.room.roomId}
            onOpenMoment={(discussionId) =>
              closeThen(close, () => router.push(discussionHref(view.room.roomId, discussionId)))
            }
          />
        </PageFrame>
      ) : (
        <PageFrame title="Moderation" onBack={() => setPage('root')}>
          <ModeratorTools scope={scope} view={view} controller={controller} state={state} />
        </PageFrame>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing[1] },
  page: { gap: spacing[3], flexShrink: 1, minHeight: 0 },
  back: { flexDirection: 'row', alignItems: 'center', gap: spacing[2], minHeight: 44 },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: borderWidth.hairline,
    borderBottomColor: content.rule,
  },
  rowWords: { flex: 1, minWidth: 0 },
  rowEnd: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
});
