import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hereView } from '@knowscroll/client-core';
import type { RoomInhabitant, RoomView } from '@knowscroll/contracts';
import { content, layout, spacing } from '@knowscroll/design-tokens';
import { Icon, IconButton, Text, useFocusRing } from '@knowscroll/ui';
import { PersonAvatar } from '../conversations/person-avatar';
import { useStatusIcons } from '../shell/status-icons';
import { RoomBand } from './identity/room-band';
import { RoomEmblem } from './identity/room-emblem';
import { iconsOnBand } from './identity/room-ground';

type Member = Extract<RoomView, { status: 'member' }>;

const FACES_SHOWN = 3;

/** The words of "Who is here: Ravi, Asha. Residents: Nova, Halley", for the button that opens the people. */
function peopleLabel(here: readonly string[], residents: readonly RoomInhabitant[]): string {
  const parts = [
    here.length === 0 ? undefined : `Who is here: ${here.join(', ')}`,
    residents.length === 0 ? undefined : `Residents: ${residents.map((entry) => entry.name).join(', ')}`,
  ].filter((part): part is string => part !== undefined);
  return parts.length === 0 ? 'Who is in the room' : parts.join('. ');
}

/**
 * The room's header (V5_04 board 1): Back to Talk, the room's emblem, the title that names the channel you are in and opens the list
 * ("Space room · 3 here" over "# general ▾"), and the faces of who is here, which open the people. The number is said only from
 * three (D-069); never "online" and never an AI among the faces. It stands on the room's own band, so each room keeps its face.
 */
export function ChannelHeader({
  view,
  channel,
  onBack,
  onList,
  onPeople,
}: {
  readonly view: Member;
  /** The channel's name as the title shows it, and whether it is a # channel. */
  readonly channel: { readonly name: string; readonly hash: boolean };
  readonly onBack: () => void;
  readonly onList: () => void;
  readonly onPeople: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { identity } = view.room;
  useStatusIcons(iconsOnBand(identity));
  const here = hereView(view.here);
  const titleFocus = useFocusRing('onDark');
  const peopleFocus = useFocusRing('onDark');
  const others = view.here.faces.filter((face) => !face.you);
  const stack = (others.length === 0 ? view.here.faces : others).slice(0, FACES_SHOWN);
  return (
    <RoomBand
      identity={identity}
      style={[styles.band, { paddingTop: insets.top + spacing['0.5'] }]}
      testID="channel-header"
    >
      {(tone) => (
        <View style={styles.row}>
          <IconButton icon="back" label="Back to Talk" variant="onSpace" onPress={onBack} testID="room-back" />
          {identity === undefined ? null : <RoomEmblem kit={identity.kit} size={36} testID="room-emblem" />}
          <View role="heading" aria-level={1} style={styles.titleFrame}>
            <Pressable
              {...titleFocus.props}
              role="button"
              accessibilityLabel="Channels and threads in this room"
              aria-haspopup="dialog"
              onPress={onList}
              style={[styles.title, titleFocus.style]}
              testID="channel-title"
            >
              <Text variant="monoXs" color={tone.inkSoft} numberOfLines={1} testID="channel-subline">
                {here.countLabel === undefined ? view.room.name : `${view.room.name} · ${here.countLabel}`}
              </Text>
              <View style={styles.name}>
                {channel.hash ? <Icon name="hash" size={14} color={tone.ink} /> : null}
                <Text variant="title" color={tone.ink} numberOfLines={1} style={styles.nameText}>
                  {channel.name}
                </Text>
                <Icon name="chevronDown" size={16} color={tone.ink} />
              </View>
            </Pressable>
          </View>
          <Pressable
            {...peopleFocus.props}
            role="button"
            accessibilityLabel={peopleLabel(
              view.here.faces.filter((face) => !face.you).map((face) => face.person.displayName),
              view.inhabitants,
            )}
            aria-haspopup="dialog"
            onPress={onPeople}
            style={[styles.faces, peopleFocus.style]}
            testID="people-open"
          >
            {stack.length === 0 ? (
              <Icon name="person" size={22} color={tone.ink} />
            ) : (
              stack.map((face) => (
                <View key={face.person.personId} style={styles.face} testID={`here-face-${face.person.personId}`}>
                  <PersonAvatar person={face.person} you={face.you} size={28} />
                </View>
              ))
            )}
          </Pressable>
        </View>
      )}
    </RoomBand>
  );
}

/** The channel's name over the desktop's centre pane (V6_D01): the people and the list are in the panes beside it. */
export function DesktopChannelHead({
  channel,
  onMenu,
}: {
  readonly channel: { readonly name: string; readonly hash: boolean };
  readonly onMenu: () => void;
}) {
  return (
    <View style={styles.desk} testID="channel-head">
      <View style={styles.deskName} role="heading" aria-level={1}>
        {channel.hash ? <Icon name="hash" size={18} color={content.ink} /> : null}
        <Text variant="displayL" numberOfLines={1} style={styles.nameText}>
          {channel.name}
        </Text>
      </View>
      <IconButton icon="more" label="Room menu" variant="plain" onPress={onMenu} testID="room-menu-open" />
    </View>
  );
}

const styles = StyleSheet.create({
  band: { paddingHorizontal: layout.gutter, paddingBottom: spacing[1], overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  titleFrame: { flex: 1, minWidth: 0 },
  title: { minHeight: 48, justifyContent: 'center', gap: spacing['0.5'] },
  name: { flexDirection: 'row', alignItems: 'center', gap: spacing[1] },
  nameText: { flexShrink: 1 },
  faces: {
    minHeight: 48,
    minWidth: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing[2],
  },
  face: { marginLeft: -spacing[2] },
  desk: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingHorizontal: layout.gutter,
    paddingVertical: spacing[2],
  },
  deskName: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
});
