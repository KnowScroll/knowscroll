import { useEffect } from 'react';
import { StyleSheet, View, type DimensionValue } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { borderWidth, radius, spacing } from '@knowscroll/design-tokens';
import { useTalkMotion } from '../motion';
import { TalkGroupCard, TalkGroupLabel } from './talk-row';
import { useTalkTheme } from './talk-theme';

/** One way of a shimmer: from its full strength to half of it, and back. */
const SHIMMER = { duration: 900, easing: Easing.inOut(Easing.quad), reduceMotion: ReduceMotion.Never };

export interface TalkListLoadingProps {
  /** What is being read, for a screen reader. */
  readonly label: string;
  /** The headings that stay where they are, and how many rows stand under each. */
  readonly groups: readonly { readonly label: string; readonly rows: number }[];
  readonly level?: 2 | 3;
}

/**
 * Talk's list while it is read for the first time (D-506): its headings are in their places, and rows without words
 * shimmer under them. Under reduced motion they hold still.
 */
export function TalkListLoading({ label, groups, level }: TalkListLoadingProps) {
  const { world, line } = useTalkTheme();
  const { reduced } = useTalkMotion();
  const strength = useSharedValue(1);
  useEffect(() => {
    if (reduced) return;
    strength.set(withRepeat(withTiming(0.5, SHIMMER), -1, true, undefined, ReduceMotion.Never));
    return () => {
      cancelAnimation(strength);
      strength.set(1);
    };
  }, [reduced, strength]);
  const pose = useAnimatedStyle(() => ({ opacity: strength.get() }));
  const bar = (width: DimensionValue, height: number) => (
    <View style={[styles.bar, { width, height, backgroundColor: world }]} />
  );
  return (
    <View role="progressbar" accessible accessibilityLabel={label} aria-busy>
      {groups.map((group) => (
        <View key={group.label}>
          <TalkGroupLabel label={group.label} level={level} />
          <TalkGroupCard>
            {Array.from({ length: group.rows }, (_, index) => (
              <View
                key={index}
                style={index === group.rows - 1 ? null : { borderBottomWidth: borderWidth.hairline, borderColor: line }}
              >
                <Animated.View style={[styles.row, pose]} testID="talk-row-loading">
                  <View style={[styles.face, { backgroundColor: world }]} />
                  <View style={styles.words}>
                    {bar('60%', 14)}
                    {bar('85%', 12)}
                  </View>
                </Animated.View>
              </View>
            ))}
          </TalkGroupCard>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: spacing['3.5'], paddingVertical: 11 },
  face: { width: 46, height: 46, borderRadius: 23 },
  words: { flex: 1, gap: spacing['2.5'] },
  bar: { borderRadius: radius.pill },
});
