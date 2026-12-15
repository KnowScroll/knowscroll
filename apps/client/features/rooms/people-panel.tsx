import { StyleSheet, View } from 'react-native';
import { joinedWords, lastHereWords, type AccountScope, type RoomMembersState } from '@knowscroll/client-core';
import type { RoomIdentity } from '@knowscroll/contracts';
import { content, spacing } from '@knowscroll/design-tokens';
import { Skeleton, Text } from '@knowscroll/ui';
import { PersonAvatar } from '../conversations/person-avatar';
import { AddFriend } from './add-friend';
import { ResidentRow } from './resident-row';
import { useNow } from './use-now';

/** What the ring means, and what residents do and do not do (V6 P07). */
const RESIDENTS_FOOTER =
  'The ring by a name means a resident, an AI that KnowScroll wrote for this room. Residents speak only while someone is here, and never message you privately.';

/** A small heading over a group of people: quiet, and a heading for a screen reader. */
function Heading({ words }: { readonly words: string }) {
  return (
    <Text variant="monoXs" color={content.ink2} heading={3} style={styles.heading}>
      {words}
    </Text>
  );
}

/**
 * Who is in the room (V5_P03, V6_D01): "Here now" with you first, "Not here now" with how long ago each was last here in a step too
 * coarse to read a time off, and "Living here" with the residents and what each is for. The ring by a resident's name is a
 * mark with a word of its own, "resident, AI", so a resident is never mistaken for a person. A room too big to list its members says
 * who is here now and the residents, and never lists the rest. The same panel is the phone's sheet and the desktop's right pane.
 *
 * In an engine room (V6_P07) the people are strangers who were put together: each person who is here says when they joined ("joined
 * Tuesday", coarse), and `addFriendScope` gives each person who is not a friend, and not blocked, an "Add friend" that sends Social's
 * friend request. Any other kind of room passes no scope and has neither.
 */
export function PeoplePanel({
  members,
  identity,
  addFriendScope,
}: {
  readonly members: RoomMembersState;
  readonly identity: RoomIdentity | undefined;
  /** The reader's account, for a room whose people are strangers; absent for any other room. */
  readonly addFriendScope?: AccountScope | undefined;
}) {
  const now = useNow(60_000);
  const view = members.view;
  if (view === undefined)
    return (
      <View style={styles.panel} testID="people-panel">
        {members.phase === 'loading' ? (
          <Skeleton rows={4} label="Loading the people in this room" />
        ) : (
          <Text variant="bodyS" color={content.ink2}>
            The people in this room aren’t available right now.
          </Text>
        )}
      </View>
    );
  const away = view.notHere;
  const footer = [
    away === undefined ? undefined : `${String(view.memberCount)} ${view.memberCount === 1 ? 'member' : 'members'}.`,
    // The ring explains the residents, so a room that has none says nothing of it.
    view.residents.length === 0 ? undefined : RESIDENTS_FOOTER,
  ]
    .filter((part) => part !== undefined)
    .join(' ');
  return (
    <View style={styles.panel} testID="people-panel">
      <Heading words={`Here now · ${String(view.here.length)}`} />
      <View role="list" accessibilityLabel="Here now" style={styles.rows}>
        {view.here.map((face) => {
          // The reader needs no line about when they joined themselves.
          const joined = face.you ? undefined : joinedWords(face.joinedAt, now);
          return (
            <View
              key={face.person.personId}
              role="listitem"
              style={styles.person}
              testID={`people-here-${face.person.personId}`}
            >
              <PersonAvatar person={face.person} you={face.you} size={32} />
              <View style={styles.name}>
                <Text variant="bodyS">{face.you ? `${face.person.displayName} (you)` : face.person.displayName}</Text>
                {joined === undefined ? null : (
                  <Text variant="metaS" color={content.ink2}>
                    {joined}
                  </Text>
                )}
              </View>
              {addFriendScope === undefined || face.you ? null : (
                <AddFriend scope={addFriendScope} person={face.person} />
              )}
            </View>
          );
        })}
      </View>
      {away === undefined || away.length === 0 ? null : (
        <>
          <Heading words={`Not here now · ${String(away.length)}`} />
          <View role="list" accessibilityLabel="Not here now" style={styles.rows}>
            {away.map((entry) => {
              // Someone who never opened the room has no "last here"; when they joined is the line instead.
              const words = lastHereWords(entry.lastHere) ?? joinedWords(entry.joinedAt, now);
              return (
                <View
                  key={entry.person.personId}
                  role="listitem"
                  style={[styles.person, styles.away]}
                  testID={`people-away-${entry.person.personId}`}
                >
                  <PersonAvatar person={entry.person} size={32} />
                  <View style={styles.name}>
                    <Text variant="bodyS">{entry.person.displayName}</Text>
                    {words === undefined ? null : (
                      <Text variant="metaS" color={content.ink2}>
                        {words}
                      </Text>
                    )}
                  </View>
                  {addFriendScope === undefined ? null : <AddFriend scope={addFriendScope} person={entry.person} />}
                </View>
              );
            })}
          </View>
        </>
      )}
      {view.residents.length === 0 ? null : (
        <>
          <Heading words="Living here · written for this room" />
          <View role="list" accessibilityLabel="Living here" style={styles.rows}>
            {view.residents.map((resident) => (
              <ResidentRow
                key={resident.residentId}
                resident={resident}
                kit={identity?.kit}
                testID={`people-resident-${resident.residentId}`}
              />
            ))}
          </View>
        </>
      )}
      {footer === '' ? null : (
        <Text variant="metaS" color={content.ink2} style={styles.footer} testID="people-footer">
          {footer}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: spacing[2] },
  heading: { paddingTop: spacing[2] },
  rows: { gap: spacing[1] },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], minHeight: 44 },
  away: { opacity: 0.8 },
  name: { flex: 1, minWidth: 0 },
  footer: { paddingTop: spacing[3] },
});
