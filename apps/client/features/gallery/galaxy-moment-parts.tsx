import { Pressable, StyleSheet, View } from 'react-native';
import { universe } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';
import { SpaceChip } from '../universe/space-chip';
import type { MomentState } from '../universe/voyage/galaxy/galaxy-moment';
import type { GalaxyFixture } from './galaxy-gallery-fixtures';

/** The two sentences of the moment, in the product's voice: plain words, the subject's own name. */
export const momentSentence = (line: 1 | 2, subject: string): string =>
  line === 1 ? `${subject} has outgrown one star.` : `${subject} is a galaxy now.`;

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

/** The one line of the moment, over the sky below the galaxy. A picture for the eye; a screen reader hears it once. */
export function MomentCaption({
  line,
  opacity,
  subject,
}: {
  readonly line: 1 | 2;
  readonly opacity: number;
  readonly subject: string;
}) {
  return (
    <View
      pointerEvents="none"
      style={styles.caption}
      accessibilityLiveRegion="polite"
      role="status"
      testID="galaxy-moment-caption"
    >
      <Text variant="title" color={universe.label} align="center" style={{ opacity }}>
        {momentSentence(line, subject)}
      </Text>
    </View>
  );
}

/**
 * Anywhere on the screen skips the moment, as a flight's tap does; the chip is the same for the keyboard and a screen
 * reader (the layer under it is neither a tab stop nor read out). Under reduced motion it moves on to the galaxy's still.
 */
export function MomentSkip({
  onSkip,
  reducedMotion,
}: {
  readonly onSkip: () => void;
  readonly reducedMotion: boolean;
}) {
  return (
    <>
      <Pressable
        style={StyleSheet.absoluteFill}
        focusable={false}
        tabIndex={-1}
        aria-hidden
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        onPress={onSkip}
        testID="galaxy-moment-skip-area"
      />
      <View pointerEvents="box-none" style={styles.chip}>
        <SpaceChip
          label={reducedMotion ? 'Next' : 'Skip'}
          accessibilityLabel={reducedMotion ? 'Show the galaxy' : 'Skip to the galaxy'}
          variant="ghost"
          glass
          onPress={onSkip}
          testID="galaxy-moment-skip"
        />
      </View>
    </>
  );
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
  caption: { position: 'absolute', left: 24, right: 24, bottom: 132 },
  chip: { position: 'absolute', left: 0, right: 0, bottom: 56, alignItems: 'center' },
});
