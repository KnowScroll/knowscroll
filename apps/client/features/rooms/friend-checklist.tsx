import { StyleSheet, View } from 'react-native';
import type { FriendChoices } from '@knowscroll/client-core';
import { content, spacing } from '@knowscroll/design-tokens';
import { Banner, Text } from '@knowscroll/ui';
import { FriendCheckRow } from '../sharing/friend-check-row';
import { GroupLabel } from '../sharing/step-header';

/**
 * The person's friends as a list to tick (V6_P09 "Invite friends", V6_P12 "Invite friends"): the people they talk to first under
 * "Recent", then the others. A friend named in `noteOf` shows that word ("Invited") and cannot be ticked again. While the list loads,
 * fails or is empty it says so in a line.
 */
export function FriendChecklist({
  friends,
  selected,
  locked,
  full,
  noteOf,
  onToggle,
}: {
  readonly friends: { readonly status: 'loading' | 'ready' | 'failed' } & FriendChoices;
  readonly selected: readonly string[];
  /** Nothing can be ticked or unticked: a request is in flight. */
  readonly locked: boolean;
  /** No more friends can be ticked; those already ticked can still be unticked. */
  readonly full: boolean;
  readonly noteOf?: (personId: string) => string | undefined;
  readonly onToggle: (personId: string) => void;
}) {
  if (friends.status === 'loading' && friends.items.length === 0)
    return (
      <Text variant="meta" color={content.ink2}>
        Loading your friends…
      </Text>
    );
  if (friends.status === 'failed')
    return <Banner kind="error" lead="Couldn’t load your friends." message="Check your connection and try again." />;
  if (friends.items.length === 0)
    return <Text variant="bodyS">You haven’t got any friends here yet. Invite a friend from Talk first.</Text>;
  const row = (person: FriendChoices['items'][number]) => {
    const note = noteOf?.(person.personId);
    const ticked = selected.includes(person.personId);
    return (
      <FriendCheckRow
        key={person.personId}
        person={person}
        note={note}
        selected={ticked}
        disabled={locked || note !== undefined || (!ticked && full)}
        onToggle={() => onToggle(person.personId)}
      />
    );
  };
  const recent = friends.items.slice(0, friends.recentCount);
  const others = friends.items.slice(friends.recentCount);
  return (
    <View role="group" accessibilityLabel="Friends to invite" style={styles.rows}>
      {recent.length === 0 ? null : <GroupLabel>Recent</GroupLabel>}
      {recent.map(row)}
      {others.length === 0 ? null : <GroupLabel>{recent.length === 0 ? 'Friends' : 'More friends'}</GroupLabel>}
      {others.map(row)}
    </View>
  );
}

const styles = StyleSheet.create({ rows: { gap: spacing[1] } });
