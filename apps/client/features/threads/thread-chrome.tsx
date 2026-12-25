import { StyleSheet, View } from 'react-native';
import type { ContentThreadState } from '@knowscroll/client-core';
import type { ConversationContentProjection } from '@knowscroll/contracts';
import { borderWidth, content, layout, radius, spacing } from '@knowscroll/design-tokens';
import { Button, IconButton, Tag, Text } from '@knowscroll/ui';
import { PersonAvatar } from '../conversations/person-avatar';

/** The title a thread goes by: the name its starter gave it, else the title of what it is about. */
export function threadTitle(state: Pick<ContentThreadState, 'name' | 'root'>): string {
  if (state.name !== undefined) return state.name;
  const root: ConversationContentProjection | undefined = state.root;
  if (root?.status === 'available') return root.metadata.title;
  if (root?.status === 'corrected') return root.current.metadata.title;
  return 'Shared thread';
}

/** A room thread's top bar: Back, the title, who is in it, and the people and options controls. Rooms keep it until their own pass. */
export function ThreadHeader({
  title,
  people,
  onBack,
  onMap,
  onMenu,
}: {
  readonly title: string;
  /** Names of the participants, for the line under the title. */
  readonly people: string | undefined;
  readonly onBack: () => void;
  /** Offered only once the thread has several branches (X04); never for a first exploration. */
  readonly onMap?: (() => void) | undefined;
  readonly onMenu: (() => void) | undefined;
}) {
  return (
    <View style={styles.header}>
      <IconButton icon="back" label="Back" onPress={onBack} />
      <View style={styles.title}>
        {/* With the Map beside it the title has less room: it wraps rather than losing its end. */}
        <Text variant="title" heading={1} numberOfLines={onMap === undefined ? 1 : 2}>
          {title}
        </Text>
        {people === undefined ? null : (
          <Text variant="meta" color={content.ink2} numberOfLines={1}>
            {people}
          </Text>
        )}
      </View>
      {onMap === undefined ? null : (
        <Button label="Map" size="sm" variant="ghost" onPress={onMap} testID="thread-map-button" />
      )}
      {onMenu === undefined ? null : <IconButton icon="more" label="Thread options" onPress={onMenu} />}
    </View>
  );
}

/** The invitation, before the person has joined: what it is about and who asked, nothing of the conversation. */
export function InvitationView({
  state,
  onJoin,
  onDecline,
}: {
  readonly state: ContentThreadState;
  readonly onJoin: () => void;
  readonly onDecline: () => void;
}) {
  const root = state.root;
  const metadata =
    root?.status === 'available' ? root.metadata : root?.status === 'corrected' ? root.current.metadata : undefined;
  const inviter = state.invitedBy;
  return (
    <View style={styles.invitation}>
      <View style={styles.invitationCard}>
        {inviter === undefined ? null : <PersonAvatar person={inviter} size={44} />}
        <Text variant="title" heading={1}>
          {inviter === undefined ? 'You’re invited' : `${inviter.displayName} invited you to explore this`}
        </Text>
        {metadata === undefined ? (
          <Text variant="bodyS" color={content.ink2}>
            This isn’t available any more, but you can still join the conversation.
          </Text>
        ) : (
          <>
            <Tag label={metadata.kind === 'reel' ? 'Reel' : 'Scroll'} />
            <Text variant="ui">{metadata.title}</Text>
            {metadata.summary === '' ? null : (
              <Text variant="bodyS" color={content.ink2} numberOfLines={4}>
                {metadata.summary}
              </Text>
            )}
          </>
        )}
        <Text variant="meta" color={content.ink}>
          Once you join, you can read everything already said in this thread.
        </Text>
        <Text variant="meta" color={content.ink2}>
          Watch or read it in any order, at your own pace. Joining does not tell anyone what you have seen.
        </Text>
      </View>
      <Button label="Join this thread" variant="primary" fullWidth busy={state.responding} onPress={onJoin} />
      <Button label="Not now" variant="default" fullWidth disabled={state.responding} onPress={onDecline} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[2],
    paddingHorizontal: layout.gutter,
    paddingVertical: spacing[2],
    borderBottomWidth: borderWidth.regular,
    borderBottomColor: content.ink,
  },
  title: { flex: 1 },
  invitation: {
    padding: layout.gutter,
    gap: spacing[3],
    width: '100%',
    maxWidth: layout.measureDesktop,
    alignSelf: 'center',
  },
  invitationCard: {
    gap: spacing[3],
    padding: spacing[5],
    alignItems: 'flex-start',
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    borderRadius: radius.panel,
    backgroundColor: content.paper,
  },
});
