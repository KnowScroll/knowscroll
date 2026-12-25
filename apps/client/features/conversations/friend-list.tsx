import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ShareTarget } from '@knowscroll/client-core';
import { spacing, universe } from '@knowscroll/design-tokens';
import { CardButton, CardField, CardRow, cardRule, Skeleton, Text } from '@knowscroll/ui';
import { PersonAvatar } from './person-avatar';
import type { FriendsRead } from './use-friends';

export interface FriendListProps {
  readonly friends: FriendsRead;
  readonly onPick: (friend: ShareTarget) => void;
  /** The person IDs that are picked, where more than one can be. Without it, pressing a friend is the choice. */
  readonly picked?: readonly string[] | undefined;
  /** How many can be picked. */
  readonly most?: number | undefined;
  /** Only one can be picked: picking another takes its place. */
  readonly one?: boolean | undefined;
  /** The choice can't change now. */
  readonly locked?: boolean | undefined;
  /** Why a friend can't be picked, if so. They are last in the list. */
  readonly noteOf?: ((personId: string) => string | undefined) | undefined;
  /** Where somebody without friends here goes. */
  readonly onInvite: () => void;
}

/** The reader's friends on a paper card, to pick from (D-506). Picking tells nobody anything. */
export function FriendList({
  friends,
  onPick,
  picked,
  most = Infinity,
  one = false,
  locked = false,
  noteOf = () => undefined,
  onInvite,
}: FriendListProps) {
  const [search, setSearch] = useState('');
  if (friends.status === 'loading') return <Skeleton rows={3} label="Loading your friends" />;
  if (friends.status === 'failed')
    return (
      <View style={styles.words} accessibilityLiveRegion="polite">
        <Text variant="bodyS" color={universe.ink}>
          Can’t load your friends right now.
        </Text>
        <CardButton wide icon="retry" label="Try again" onPress={friends.again} />
      </View>
    );
  if (friends.items.length === 0)
    return (
      <View style={styles.words}>
        <Text variant="bodyS" color={universe.ink}>
          You don’t have any friends here yet.
        </Text>
        <CardButton wide kind="main" label="Invite a friend" onPress={onInvite} />
      </View>
    );
  const wanted = search.trim().toLowerCase();
  const found = friends.items.filter(({ person }) =>
    `${person.displayName} @${person.handle}`.toLowerCase().includes(wanted),
  );
  const free = found.filter(({ person }) => noteOf(person.personId) === undefined);
  const others = found.filter(({ person }) => noteOf(person.personId) !== undefined);
  const full = picked !== undefined && picked.length >= most;
  return (
    <View style={styles.list}>
      <CardField icon="search" label="Search your friends" value={search} onChange={setSearch} />
      <View accessibilityLiveRegion="polite" style={found.length === 0 ? styles.none : null}>
        {found.length > 0 ? null : (
          <Text variant="bodyS" color={universe.ink2}>
            {`No friend called “${search.trim()}”.`}
          </Text>
        )}
      </View>
      <View>
        {free.length === 0 ? null : (
          <View role={one ? 'radiogroup' : 'list'} accessibilityLabel="Your friends">
            {free.map((friend, n) => {
              const { person } = friend;
              const checked = picked?.includes(person.personId);
              return (
                <View key={person.personId} role={one ? undefined : 'listitem'} style={n === 0 ? null : cardRule}>
                  <CardRow
                    leading={<PersonAvatar person={person} size={40} />}
                    label={person.displayName}
                    detail={`@${person.handle}`}
                    checked={checked}
                    one={one}
                    disabled={locked || (full && checked !== true)}
                    onPress={() => onPick(friend)}
                  />
                </View>
              );
            })}
          </View>
        )}
        {others.map(({ person }, n) => (
          <View key={person.personId} style={n === 0 && free.length === 0 ? null : cardRule}>
            <CardRow
              leading={<PersonAvatar person={person} size={40} />}
              label={person.displayName}
              detail={`@${person.handle}`}
              note={noteOf(person.personId)}
            />
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  words: { gap: spacing[3] },
  list: { gap: spacing[1] },
  none: { paddingVertical: spacing[4] },
});
