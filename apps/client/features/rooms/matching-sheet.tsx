import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { setMatchmakerOptIn, type AccountScope } from '@knowscroll/client-core';
import { borderWidth, content, radius, spacing } from '@knowscroll/design-tokens';
import { Banner, BottomSheet, Button, Icon, Skeleton, SwitchRow, Text } from '@knowscroll/ui';
import { closeThen } from '../../platform/close-then';
import { useShows } from '../access/shown';
import { useMatchingOptIn } from './use-matching';

/** Where a public profile is chosen: the same page that lets a person add friends. */
const PROFILE_HREF = '/friends';

const factsOf = (universe: boolean) => [
  { yes: true, words: 'They see your first name, your face and the room’s topic.' },
  { yes: false, words: `They never see ${universe ? 'your universe, ' : ''}what you read, or why you were matched.` },
  { yes: false, words: 'Nobody can join on their own. KnowScroll picks who is in.' },
  { yes: true, words: 'Leave any room any time. Block or report anyone.' },
];

/**
 * What matching is and is not, in four lines (V6_P01): what the other readers see, and what they never do. A check is a promise kept
 * for the person, a cross is something that does not happen. Each line says it in words, so the mark is a help and never the meaning.
 */
export function MatchingFacts() {
  const facts = factsOf(useShows()('words:universe'));
  return (
    <View style={styles.facts} testID="matching-facts">
      {facts.map((fact) => (
        <View key={fact.words} style={styles.fact}>
          <View style={[styles.mark, fact.yes ? styles.markYes : styles.markNo]} aria-hidden>
            <Icon name={fact.yes ? 'check' : 'close'} size={14} color={content.ink} />
          </View>
          <Text variant="bodyS" style={styles.factWords}>
            {fact.words}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Matching needs a public profile, because the people in a room see a name and a face. The way to one is the friends page. */
export function ClaimProfileFirst({ onClaim }: { readonly onClaim: () => void }) {
  return (
    <View style={styles.claim} testID="matching-claim-first">
      <Text variant="heading" heading={3}>
        Claim a profile first
      </Text>
      <Text variant="bodyS" color={content.ink2}>
        The people in a room see your name and face, so matching needs a public profile.
      </Text>
      <Button label="Claim a profile" fullWidth onPress={onClaim} testID="matching-claim" />
    </View>
  );
}

/**
 * "Meet people who read what you read" (V6_P01): the one place a person says yes to matching. The four lines come first; the switch
 * and the one button follow, and nothing is turned on until the button is pressed. Matching asks the server whether the person has a
 * public profile before it offers the button, and the server says so again when the button is pressed. Nothing here is guessed: with no
 * answer from the server there is nothing to turn on.
 */
export function MatchingSheet({
  scope,
  visible,
  onClose,
}: {
  readonly scope: AccountScope;
  readonly visible: boolean;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const { optIn, loading } = useMatchingOptIn(scope);
  const [want, setWant] = useState(true);
  const [working, setWorking] = useState(false);
  const [needsProfile, setNeedsProfile] = useState(false);
  const [failed, setFailed] = useState(false);

  const claim = () => closeThen(onClose, () => router.push(PROFILE_HREF));
  const turnOn = async () => {
    if (working) return;
    setWorking(true);
    setFailed(false);
    const outcome = await setMatchmakerOptIn(scope, { enabled: true });
    setWorking(false);
    if (outcome.kind === 'ended') return;
    if (outcome.kind === 'done') onClose();
    else if (outcome.kind === 'needs_profile') setNeedsProfile(true);
    else setFailed(true);
  };

  return (
    <BottomSheet
      visible={visible}
      title="Meet people who read what you read"
      onClose={onClose}
      testID="matching-sheet"
      fit
    >
      {optIn === undefined ? (
        loading ? (
          <Skeleton rows={3} label="Loading" />
        ) : (
          <Text variant="bodyS" color={content.ink2}>
            Matching isn’t available right now.
          </Text>
        )
      ) : (
        <View style={styles.body}>
          <Text variant="bodyS" color={content.ink2}>
            KnowScroll can put you in a small room with 4 to 8 people who keep reading the same things as you. You don’t
            know them yet.
          </Text>
          <MatchingFacts />
          {!optIn.profileClaimed || needsProfile ? (
            <ClaimProfileFirst onClaim={claim} />
          ) : (
            <>
              <SwitchRow
                label="Match me with readers"
                description="At most 3 rooms at a time"
                on={want}
                onChange={setWant}
                disabled={working}
              />
              {failed ? (
                <Banner kind="error" lead="Couldn’t turn on matching." message="Nothing changed. Try again." />
              ) : null}
              <Button
                label="Turn on matching"
                variant="primary"
                fullWidth
                busy={working}
                busyLabel="Turning on"
                disabled={!want}
                onPress={() => void turnOn()}
                testID="matching-turn-on"
              />
              <Text variant="metaS" color={content.ink2} align="center">
                You can turn it off in Settings. Your rooms stay.
              </Text>
            </>
          )}
        </View>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing[3], paddingBottom: spacing[2] },
  facts: { gap: spacing[2] },
  fact: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing[3] },
  factWords: { flex: 1, minWidth: 0 },
  mark: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markYes: { backgroundColor: content.fresh },
  markNo: { backgroundColor: content.paper2 },
  claim: {
    gap: spacing[2],
    padding: spacing[3],
    borderWidth: borderWidth.regular,
    borderColor: content.ink,
    borderRadius: radius.card,
    backgroundColor: content.paper,
  },
});
