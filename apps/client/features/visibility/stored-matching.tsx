import { useState } from 'react';
import { View } from 'react-native';
import { setMatchmakerOptIn, type AccountScope } from '@knowscroll/client-core';
import { content, spacing } from '@knowscroll/design-tokens';
import { Banner, Text } from '@knowscroll/ui';
import { useShows } from '../access/shown';
import { useStoredOptIn } from '../rooms/use-matching';
import { SwitchRow } from './choice-rows';

/**
 * The yes to Matching of somebody whose Matching page is not there now. The yes stays stored, and the server goes on noting what they
 * read for it, so the way to end it stays here until it is off. It only ends: turning matching on needs its page.
 */
export function StoredMatching({ scope }: { readonly scope: AccountScope }) {
  return useShows()('settings:matching') ? null : <MatchingSwitch scope={scope} />;
}

function MatchingSwitch({ scope }: { readonly scope: AccountScope }) {
  const { optIn } = useStoredOptIn(scope);
  const [saidYes, setSaidYes] = useState(false);
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  if (!saidYes && optIn?.enabled === true) setSaidYes(true);
  if (!saidYes || optIn === undefined) return null;
  const end = async () => {
    setWorking(true);
    setFailed(false);
    const outcome = await setMatchmakerOptIn(scope, { enabled: false });
    setWorking(false);
    setFailed(outcome.kind !== 'done' && outcome.kind !== 'ended');
  };
  return (
    <View style={{ gap: spacing[2] }}>
      <Text variant="label" color={content.ink2} heading={3}>
        Matching
      </Text>
      <SwitchRow
        testID="stored-matching"
        label="Match me with readers"
        description="While this is on, KnowScroll notes what you read for it. Turn it off and those notes are deleted."
        checked={optIn.enabled}
        disabled={working || !optIn.enabled}
        onPress={() => void end()}
      />
      {failed ? <Banner kind="error" lead="Couldn’t change matching." message="Nothing changed. Try again." /> : null}
    </View>
  );
}
