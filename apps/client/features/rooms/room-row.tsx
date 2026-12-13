import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { roomRowView } from '@knowscroll/client-core';
import type { RoomListItem } from '@knowscroll/contracts';
import { borderWidth, content, radius, spacing } from '@knowscroll/design-tokens';
import { Icon, RowLink, Tag, Text } from '@knowscroll/ui';
import { RoomEmblem } from './identity/room-emblem';
import { roomHref } from './room-links';
import { useTalkListLook } from '../conversations/talk-list-look';

/**
 * The words under a room's name in Talk: the room's own line, the one its page opens with, or that the person was invited. A paused
 * room says so first, and so does an engine room that is resting. No counts, no activity.
 */
export function roomRowSubtitle(item: RoomListItem): string {
  if (item.standing === 'invited') return 'You’re invited to this room';
  if (item.room.status === 'open') return item.room.description;
  return `${item.room.status === 'resting' ? 'Resting' : 'Paused'} · ${item.room.description}`;
}

/**
 * A room the person belongs to or was invited to, listed in Talk (D-006 o). Opening it records nothing about anyone. At its end it
 * can show the reader's own marks and nobody else's: "@ N" for unread mentions of them, a count of new messages when they chose
 * All messages ("99+" at the cap), and a muted mark when they chose Off. The same words are in the row's accessible name.
 */
export function RoomRow({ item }: { readonly item: RoomListItem }) {
  const router = useRouter();
  const href = roomHref(item.room.roomId);
  const subtitle = roomRowSubtitle(item);
  const marks = roomRowView(item);
  const spoken = [marks.mentions?.label, marks.unread?.label, marks.muted?.label].filter((word) => word !== undefined);
  const look = useTalkListLook();
  return (
    <View style={[styles.frame, { borderBottomColor: look.rule }]}>
      <RowLink
        label={`Room ${item.room.name}, ${subtitle}${spoken.map((word) => `, ${word}`).join('')}`}
        href={href}
        onPress={() => router.push(href)}
        tint={look.tint}
        focusTone={look.focusTone}
        testID={`talk-room-${item.room.roomId}`}
      >
        <View style={styles.row}>
          {item.room.identity === undefined ? (
            <View style={[styles.tile, { backgroundColor: look.tile }]} aria-hidden>
              <Icon name="universe" size={20} color={look.tileGlyph} />
            </View>
          ) : (
            <RoomEmblem kit={item.room.identity.kit} size={44} testID={`talk-room-emblem-${item.room.roomId}`} />
          )}
          <View style={styles.text}>
            <View style={styles.title}>
              <Text variant="bodyS" color={look.text} numberOfLines={1} style={styles.grow}>
                {item.room.name}
              </Text>
              {item.room.kind === 'private' ? <Tag label="Private" /> : null}
              {item.standing === 'invited' ? <Tag variant="part" label="Invited" /> : null}
            </View>
            <Text variant="meta" color={look.quiet} numberOfLines={1}>
              {subtitle}
            </Text>
          </View>
          {marks.mentions === undefined && marks.unread === undefined && marks.muted === undefined ? null : (
            <View style={styles.end}>
              {marks.mentions === undefined ? null : (
                <View style={[styles.badge, styles.mention]} testID={`talk-room-mentions-${item.room.roomId}`}>
                  <Text variant="monoXs" color={content.onAccent}>
                    {marks.mentions.text}
                  </Text>
                </View>
              )}
              {marks.unread === undefined ? null : (
                <View
                  style={[styles.badge, { backgroundColor: look.text }]}
                  testID={`talk-room-unread-${item.room.roomId}`}
                >
                  <Text variant="monoXs" color={look.dark ? content.ink : content.paper}>
                    {marks.unread.text}
                  </Text>
                </View>
              )}
              {marks.muted === undefined ? null : (
                <View testID={`talk-room-muted-${item.room.roomId}`}>
                  <Icon name="volumeOff" size={18} color={look.quiet} />
                </View>
              )}
            </View>
          )}
        </View>
      </RowLink>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderBottomWidth: borderWidth.hairline, borderBottomColor: content.rule },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing[3] },
  tile: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: content.ink,
  },
  text: { flex: 1, gap: spacing['0.5'] },
  title: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  grow: { flex: 1 },
  end: { flexDirection: 'row', alignItems: 'center', gap: spacing[2] },
  badge: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: spacing[2],
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mention: { backgroundColor: content.accent },
});
