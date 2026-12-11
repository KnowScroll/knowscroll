import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { notifyWords, type AccountScope, type RoomController, type RoomState } from '@knowscroll/client-core';
import type { RoomAiLevel, RoomView } from '@knowscroll/contracts';
import { borderWidth, content, spacing } from '@knowscroll/design-tokens';
import { BottomSheet, Button, Icon, Text } from '@knowscroll/ui';
import { closeThen } from '../../platform/close-then';
import { AiHere } from './ai-here';
import { NotifyChoices } from './notify-sheet';
import { discussionHref } from './room-links';
import { ModeratorTools, RULE_WORDS, WhoIsHere } from './room-parts';
import { SkyContent } from './sky-content';
import { TopicsList } from './topics-list';

type Member = Extract<RoomView, { status: 'member' }>;
type Page = 'root' | 'about' | 'ai' | 'notify' | 'pins' | 'sky' | 'moderation';

const LEVEL_WORDS: Record<RoomAiLevel, string> = { lively: 'Lively', quieter: 'Quieter', off: 'Off' };

function MenuRow({
  label,
  value,
  onPress,
  testID,
}: {
  readonly label: string;
  readonly value?: string;
  readonly onPress?: () => void;
  readonly testID?: string;
}) {
  const inner = (
    <>
      <Text variant="ui">{label}</Text>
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
 * The room menu (V5_P12): About and guidelines, AI here (only in a room that has residents), Pins, Room sky, Notifications, a moderator's
 * tools and Leave. It opens from the room's list, or from a desktop's channel head. It is where the AI notice lives for good after it was
 * shown once, and where the member's own AI level, keep-out choice and notification choice (V6_P08) are changed. Sharing into the room is
 * the "+" in the message box, so it is not here.
 */
export function RoomMenu({
  scope,
  view,
  controller,
  state,
  visible,
  onClose,
}: {
  readonly scope: AccountScope;
  readonly view: Member;
  readonly controller: RoomController;
  readonly state: RoomState;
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
  return (
    // `fit` on the sky page: it scrolls under the room's name and Close, as the sky sheet does.
    <BottomSheet visible={visible} title={view.room.name} onClose={close} testID="room-menu" fit={page === 'sky'}>
      {page === 'root' ? (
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
  rowEnd: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
});
