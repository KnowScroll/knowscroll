import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { markWords, roomRowView } from '@knowscroll/client-core';
import type { RoomListItem } from '@knowscroll/contracts';
import { Icon, TalkRow } from '@knowscroll/ui';
import { ROW_FACE, rowName } from '../conversations/person-row';
import { useTalkListLook } from '../conversations/talk-list-look';
import { RoomEmblem } from './identity/room-emblem';
import { roomHref } from './room-links';

/**
 * The words under a room's name in Talk: the room's own line, the one its page opens with, or that the person was invited. A closed
 * room says so first, and so does an engine room that is resting. No counts, no activity.
 */
export function roomRowSubtitle(item: RoomListItem): string {
  if (item.standing === 'invited') return 'You’re invited to this room';
  if (item.room.status === 'open') return item.room.description;
  return `${item.room.status === 'resting' ? 'Resting' : 'Closed'} · ${item.room.description}`;
}

/**
 * A room the person belongs to or was invited to, listed in Talk (D-006 o). Opening it records nothing about anyone. At its end it
 * can show the reader's own marks and nobody else's: "@ N" for unread mentions of them, a count of new messages when they chose
 * All messages ("99+" at the cap), and the bell that is off when they chose Off. The same words are in the row's accessible name.
 * Among what a search found (`found` is what was searched for) it has none of these marks and says that it is a room.
 */
export function RoomRow({ item, found }: { readonly item: RoomListItem; readonly found?: string | undefined }) {
  const router = useRouter();
  const look = useTalkListLook();
  const href = roomHref(item.room.roomId);
  const isPrivate = item.room.kind === 'private';
  const kind = isPrivate ? 'Private room' : 'Room';
  const searched = found !== undefined;
  const line = searched ? `${kind} · ${roomRowSubtitle(item)}` : roomRowSubtitle(item);
  const marks: Partial<ReturnType<typeof roomRowView>> = searched ? {} : roomRowView(item);
  return (
    <TalkRow
      label={rowName(
        `${kind} ${item.room.name}`,
        searched ? roomRowSubtitle(item) : line,
        marks.mentions?.label,
        marks.unread?.label,
        marks.muted?.label,
      )}
      href={href}
      onPress={() => router.push(href)}
      leading={
        item.room.identity === undefined ? (
          <View style={[styles.tile, { backgroundColor: look.tile }]} aria-hidden>
            <Icon name="universe" size={20} color={look.tileGlyph} />
          </View>
        ) : (
          <RoomEmblem kit={item.room.identity.kit} size={ROW_FACE} testID={`talk-room-emblem-${item.room.roomId}`} />
        )
      }
      name={item.room.name}
      found={searched ? markWords(item.room.name, found) : undefined}
      tag={searched ? undefined : item.standing === 'invited' ? 'Invited' : isPrivate ? 'Private' : undefined}
      line={line}
      mentions={marks.mentions?.text}
      count={marks.unread?.text}
      muted={marks.muted !== undefined}
      testID={`talk-room-${item.room.roomId}`}
    />
  );
}

const styles = StyleSheet.create({
  tile: {
    width: ROW_FACE,
    height: ROW_FACE,
    borderRadius: ROW_FACE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
