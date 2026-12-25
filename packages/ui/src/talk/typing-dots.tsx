import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { radius, spacing } from '@knowscroll/design-tokens';
import { ScreenReaderOnly } from '../display/screen-reader-only';
import { useTalkMotion } from '../motion';
import { Text, useTypeStyle } from '../text/text';
import { TalkBubble } from './talk-bubble';
import { useTalkTheme } from './talk-theme';

/** One round of the wave, in ms: each dot goes up and down once, a little after the one before it, and then all rest. */
const WAVE = { round: 1200, hop: 450, after: 150 };
const DOT = 8;
const HEIGHT = 4;

/**
 * A friend is writing (D-507): three dots in a bubble of theirs, as high as one line of words, where their message will
 * land. The dots rise one after another; under reduced motion they hold still. A screen reader gets `label` as words: in a
 * live place it reads words that come more surely than the name of a picture.
 */
export function TypingDots({ label, testID }: { readonly label: string; readonly testID?: string }) {
  const { reduced } = useTalkMotion();
  const { lineHeight } = useTypeStyle('bubble');
  /** How far the round is, in ms. */
  const time = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    const round = withTiming(WAVE.round, {
      duration: WAVE.round,
      easing: Easing.linear,
      reduceMotion: ReduceMotion.Never,
    });
    time.set(withRepeat(round, -1, false, undefined, ReduceMotion.Never));
    return () => {
      cancelAnimation(time);
      time.set(0);
    };
  }, [reduced, time]);
  return (
    <View testID={testID}>
      <ScreenReaderOnly>
        <Text variant="meta">{label}</Text>
      </ScreenReaderOnly>
      <View aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <TalkBubble mine={false}>
          <View style={[styles.dots, { height: lineHeight }]}>
            {[0, 1, 2].map((place) => (
              <Dot key={place} time={time} after={place * WAVE.after} />
            ))}
          </View>
        </TalkBubble>
      </View>
    </View>
  );
}

function Dot({ time, after }: { readonly time: SharedValue<number>; readonly after: number }) {
  const { bubbleOther } = useTalkTheme();
  const pose = useAnimatedStyle(() => {
    const hop = Math.min(1, Math.max(0, (time.get() - after) / WAVE.hop));
    return { transform: [{ translateY: -HEIGHT * Math.sin(Math.PI * hop) }] };
  }, [after, time]);
  return <Animated.View testID="typing-dot" style={[styles.dot, { backgroundColor: bubbleOther.text }, pose]} />;
}

const styles = StyleSheet.create({
  dots: { flexDirection: 'row', alignItems: 'center', gap: spacing['1.5'] },
  /** Quiet, and still 3.4 to 1 against the bubble. */
  dot: { width: DOT, height: DOT, borderRadius: radius.pill, opacity: 0.55 },
});
