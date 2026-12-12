import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { setMatchmakerOptIn, type AccountScope } from '@knowscroll/client-core';
import { content, spacing } from '@knowscroll/design-tokens';
import { SwitchRow, Text } from '@knowscroll/ui';
import { useMatchingOptIn } from './use-matching';

/**
 * "Tell me when I'm matched into a new room" (V6_P08): one switch for every room, shown under a room's own Notifications because
 * that is where a person thinks about what they are told. It is the person's own setting and may be changed whether or not matching is
 * on. A change is shown at once and put back, with a line saying so, when the server does not take it. Until the setting has been
 * read there is nothing to show.
 */
export function MatchNotifySwitch({ scope }: { readonly scope: AccountScope }) {
  const { optIn } = useMatchingOptIn(scope);
  const [wanted, setWanted] = useState<boolean>();
  const [failed, setFailed] = useState(false);
  const [working, setWorking] = useState(false);
  if (optIn === undefined) return null;
  const on = wanted ?? optIn.notifyOnMatch;
  const change = async (next: boolean) => {
    if (working) return;
    setWorking(true);
    setFailed(false);
    setWanted(next);
    const outcome = await setMatchmakerOptIn(scope, { notifyOnMatch: next });
    setWorking(false);
    if (outcome.kind === 'ended') return;
    // What the server holds is the truth: a saved change is now in the opt-in, a refused one is put back.
    setWanted(undefined);
    if (outcome.kind !== 'done') setFailed(true);
  };
  return (
    <View style={styles.box} testID="match-notify">
      <SwitchRow
        label="Tell me when I’m matched into a new room"
        description="Applies to all rooms"
        on={on}
        onChange={(next) => void change(next)}
        disabled={working}
      />
      {failed ? (
        <Text variant="metaS" color={content.ink2}>
          Couldn’t save that. Nothing changed.
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ box: { gap: spacing[1] } });
