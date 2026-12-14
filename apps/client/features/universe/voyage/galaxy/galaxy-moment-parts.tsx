import { Pressable, StyleSheet, View } from 'react-native';
import { universe } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';
import { SpaceChip } from '../../space-chip';

/** The two sentences of the moment, in the product's voice: plain words, the subject's own name. */
export const momentSentence = (line: 1 | 2, subject: string): string =>
  line === 1 ? `${subject} has outgrown one star.` : `${subject} is a galaxy now.`;

/**
 * The one line of the moment, over the sky below the galaxy. A picture for the eye; a screen reader hears it once. `line` 0 is
 * no sentence yet: the status region stands empty and the sentence is set into it, so a screen reader announces each one (a
 * live region that appears with its words in it is not read out).
 */
export function MomentCaption({
  line,
  opacity,
  subject,
  bottom = CAPTION_BOTTOM,
}: {
  readonly line: 0 | 1 | 2;
  readonly opacity: number;
  readonly subject: string;
  /** How far the sentence stands above the bottom of the screen; the Universe lifts it clear of its bottom chrome. */
  readonly bottom?: number;
}) {
  return (
    <View
      pointerEvents="none"
      style={[styles.caption, { bottom }]}
      accessibilityLiveRegion="polite"
      role="status"
      testID="galaxy-moment-caption"
    >
      <Text variant="title" color={universe.label} align="center" style={{ opacity }}>
        {line === 0 ? '' : momentSentence(line, subject)}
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
  bottom = SKIP_BOTTOM,
}: {
  readonly onSkip: () => void;
  readonly reducedMotion: boolean;
  /** How far the chip stands above the bottom of the screen; the Universe lifts it clear of its bottom chrome. */
  readonly bottom?: number;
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
      <View pointerEvents="box-none" style={[styles.chip, { bottom }]}>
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

/** Where the sentence and the chip stand on a page with nothing at its bottom (the gallery's). */
const CAPTION_BOTTOM = 132;
const SKIP_BOTTOM = 56;

const styles = StyleSheet.create({
  caption: { position: 'absolute', left: 24, right: 24 },
  chip: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
});
