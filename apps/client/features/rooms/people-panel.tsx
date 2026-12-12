import { StyleSheet, View } from 'react-native';
import { lastHereWords, type RoomMembersState } from '@knowscroll/client-core';
import type { RoomIdentity } from '@knowscroll/contracts';
import { content, spacing } from '@knowscroll/design-tokens';
import { Skeleton, Text } from '@knowscroll/ui';
import { PersonAvatar } from '../conversations/person-avatar';
import { ResidentMark, foregroundOnColour, residentColourOf } from './identity/room-emblem';
import { OrbitRing } from './orbit-ring';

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
 */
export function PeoplePanel({
  members,
  identity,
}: {
  readonly members: RoomMembersState;
  readonly identity: RoomIdentity | undefined;
}) {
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
        {view.here.map((face) => (
          <View
            key={face.person.personId}
            role="listitem"
            style={styles.person}
            testID={`people-here-${face.person.personId}`}
          >
            <PersonAvatar person={face.person} size={32} />
            <Text variant="bodyS" style={styles.name}>
              {face.you ? `${face.person.displayName} (you)` : face.person.displayName}
            </Text>
          </View>
        ))}
      </View>
      {away === undefined || away.length === 0 ? null : (
        <>
          <Heading words={`Not here now · ${String(away.length)}`} />
          <View role="list" accessibilityLabel="Not here now" style={styles.rows}>
            {away.map((entry) => {
              const words = lastHereWords(entry.lastHere);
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
              <View
                key={resident.residentId}
                role="listitem"
                style={styles.person}
                testID={`people-resident-${resident.residentId}`}
              >
                {identity === undefined ? (
                  <View
                    style={[styles.residentFallback, { backgroundColor: residentColourOf(resident.colour) }]}
                    aria-hidden
                    testID="resident-fallback-mark"
                  >
                    <Text variant="ui" color={foregroundOnColour(residentColourOf(resident.colour))}>
                      {resident.name.slice(0, 1)}
                    </Text>
                  </View>
                ) : (
                  <ResidentMark kit={identity.kit} resident={resident} size={32} />
                )}
                <View style={styles.name}>
                  <View style={styles.residentName}>
                    <Text variant="bodyS">{resident.name}</Text>
                    <OrbitRing size={16} label="resident, AI" />
                  </View>
                  <Text variant="metaS" color={content.ink2}>
                    {resident.blurb}
                  </Text>
                </View>
              </View>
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
  residentName: { flexDirection: 'row', alignItems: 'center', gap: spacing[1] },
  residentFallback: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: { paddingTop: spacing[3] },
});
