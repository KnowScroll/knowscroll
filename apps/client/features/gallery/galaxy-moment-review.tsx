import { StyleSheet, View } from 'react-native';
import { SpaceChip } from '../universe/space-chip';
import type { MomentState } from '../universe/voyage/galaxy/galaxy-moment';
import type { GalaxyFixture } from './galaxy-gallery-fixtures';

/** The header's words while the moment plays: the star until the galaxy forms, then the galaxy (`wordsAt`'s own). */
export function momentWords(moment: MomentState, fixture: GalaxyFixture) {
  const forming = moment.stage === 'form' || moment.stage === 'settle';
  const planets = fixture.stars.length;
  return {
    title: fixture.name,
    line: forming
      ? `A galaxy · ${planets} stars turning round one black hole`
      : `A star · ${planets} ${planets === 1 ? 'planet' : 'planets'}`,
    // The pill stands where the galaxy's will, so the header does not move when the moment ends.
    back: fixture.clusterName,
  };
}

/** For the owner's review: play the moment again from the star. */
export function MomentReplay({ onReplay }: { readonly onReplay: () => void }) {
  return (
    <View pointerEvents="box-none" style={styles.chip}>
      <SpaceChip label="Play again" variant="ghost" glass onPress={onReplay} testID="galaxy-moment-replay" />
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { position: 'absolute', left: 0, right: 0, bottom: 56, alignItems: 'center' },
});
