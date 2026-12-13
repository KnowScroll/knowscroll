import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { readFriendOffer, sendFriendRequest, type AccountScope, type FriendOffer } from '@knowscroll/client-core';
import type { PublicPersonRef } from '@knowscroll/contracts';
import { content, spacing } from '@knowscroll/design-tokens';
import { Button, Text } from '@knowscroll/ui';
import { newCommandId } from '../../platform/command-id';

/**
 * "Add friend" beside a person in an engine room's people panel (V6_P07). It reads the pair with that person first and draws a button only
 * for someone who is not a friend and not blocked, so nothing is offered for anyone else and nothing says why. Pressing it sends the
 * friend request Social already has; a person who was asked reads "Request sent". A request that did not go says so and can be tried
 * again as the same command; a pair that changed meanwhile is read again.
 */
export function AddFriend({ scope, person }: { readonly scope: AccountScope; readonly person: PublicPersonRef }) {
  const [offer, setOffer] = useState<FriendOffer>();
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  // One ID per intent (this person at this revision): a retry after an unknown outcome is the same request.
  const commandId = useRef<string | undefined>(undefined);
  const mounted = useRef(true);
  const personId = person.personId;

  useEffect(() => {
    mounted.current = true;
    void readFriendOffer(scope, person).then((read) => {
      if (mounted.current) setOffer(read);
    });
    return () => {
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the person is the same one while their ID is
  }, [scope, personId]);

  if (offer === undefined || offer.kind === 'none') return null;
  if (offer.kind === 'requested')
    return (
      <Text variant="metaS" color={content.ink2} testID={`people-requested-${personId}`}>
        Request sent
      </Text>
    );
  const { pairRevision } = offer;
  const send = async () => {
    if (sending) return;
    setSending(true);
    setFailed(false);
    const id = (commandId.current ??= newCommandId());
    const outcome = await sendFriendRequest(scope, person, pairRevision, id);
    if (!mounted.current || outcome === 'ended') return;
    setSending(false);
    if (outcome === 'done') setOffer({ kind: 'requested' });
    else if (outcome === 'unavailable') setOffer({ kind: 'none' });
    else if (outcome === 'stale') {
      commandId.current = undefined;
      setOffer(await readFriendOffer(scope, person));
    } else setFailed(true);
  };
  return (
    <View style={styles.box}>
      <Button
        label="Add friend"
        accessibilityLabel={`Add friend, ${person.displayName}`}
        size="sm"
        icon="plus"
        busy={sending}
        busyLabel="Sending"
        onPress={() => void send()}
        testID={`people-add-friend-${personId}`}
      />
      {failed ? (
        <Text variant="metaS" color={content.ink2}>
          Couldn’t send the request. Try again.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ box: { alignItems: 'flex-end', gap: spacing[1] } });
