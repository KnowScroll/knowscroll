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
  /** Where somebody without friends here goes. */
  readonly onInvite: () => void;
}

/** The reader's friends on a paper card, to pick from (D-506). Picking tells nobody anything. */
export function FriendList({ friends, onPick, picked, most = Infinity, onInvite }: FriendListProps) {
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
      {found.length === 0 ? null : (
        <View role="list" accessibilityLabel="Your friends">
          {found.map((friend, n) => {
            const { person } = friend;
            const checked = picked?.includes(person.personId);
            return (
              <View key={person.personId} role="listitem" style={n === 0 ? null : cardRule}>
                <CardRow
                  leading={<PersonAvatar person={person} size={40} />}
                  label={person.displayName}
                  detail={`@${person.handle}`}
                  checked={checked}
                  disabled={full && checked !== true}
                  onPress={() => onPick(friend)}
                />
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  words: { gap: spacing[3] },
  list: { gap: spacing[1] },
  none: { paddingVertical: spacing[4] },
});
