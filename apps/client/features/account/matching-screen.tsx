import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { setMatchmakerOptIn } from '@knowscroll/client-core';
import { content, spacing } from '@knowscroll/design-tokens';
import { Banner, Skeleton, SwitchRow, Text } from '@knowscroll/ui';
import { useAccountScope } from '../../providers/account-scope';
import { ClaimProfileFirst, MatchingFacts } from '../rooms/matching-sheet';
import { MatchNotifySwitch } from '../rooms/match-notify-switch';
import { useMatchingOptIn } from '../rooms/use-matching';
import { SettingsLabel } from './settings-parts';
import { SettingsPage } from './settings-page';

/**
 * `/account/matching` (V6_P01): the same yes as the sheet in Talk, as a switch that can be turned off again. Turning it off stops new
 * invitations and leaves every room as it is. The "Tell me when I'm matched" switch is beside it. Nothing is guessed: with no answer
 * from the server there is nothing to switch, and a person with no public profile is asked to claim one first.
 */
function MatchingBody() {
  const router = useRouter();
  const { state } = useAccountScope();
  const scope = state.status === 'signed_in' ? state.scope : undefined;
  const { optIn, loading } = useMatchingOptIn(scope);
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [needsProfile, setNeedsProfile] = useState(false);
  if (scope === undefined) return <Text variant="bodyS">Sign in to meet readers.</Text>;
  if (optIn === undefined)
    return loading ? (
      <Skeleton rows={3} label="Loading" />
    ) : (
      <Text variant="bodyS" color={content.ink2}>
        Matching isn’t available right now.
      </Text>
    );
  const change = async (enabled: boolean) => {
    if (working) return;
    setWorking(true);
    setFailed(false);
    const outcome = await setMatchmakerOptIn(scope, { enabled });
    setWorking(false);
    if (outcome.kind === 'needs_profile') setNeedsProfile(true);
    else if (outcome.kind !== 'done' && outcome.kind !== 'ended') setFailed(true);
  };
  const mustClaim = !optIn.enabled && (!optIn.profileClaimed || needsProfile);
  return (
    <>
      <Text variant="body">
        KnowScroll can put you in a small room with 4 to 8 people who keep reading the same things as you. You don’t
        know them yet.
      </Text>
      <MatchingFacts />
      <SettingsLabel>Matching</SettingsLabel>
      {mustClaim ? (
        <ClaimProfileFirst onClaim={() => router.push('/friends')} />
      ) : (
        <SwitchRow
          label="Match me with readers"
          description="At most 3 rooms at a time. Turning it off stops new invitations. Your rooms stay."
          on={optIn.enabled}
          onChange={(enabled) => void change(enabled)}
          disabled={working}
        />
      )}
      {failed ? <Banner kind="error" lead="Couldn’t change matching." message="Nothing changed. Try again." /> : null}
      <View style={{ paddingTop: spacing[2] }}>
        <MatchNotifySwitch scope={scope} />
      </View>
    </>
  );
}

export function MatchingScreen() {
  return (
    <SettingsPage title="Matching" current="matching">
      <MatchingBody />
    </SettingsPage>
  );
}
