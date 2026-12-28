import { Pressable, StyleSheet, Text, View } from 'react-native';
import { story } from '@knowscroll/design-tokens';
import { useDisplay } from '../../display/display';
import { useFocusRing } from '../../display/focus-ring';
import { Icon } from '../../icons/icon';
import type { IconName } from '../../icons/icon-paths';
import { solidControl } from './controls-rows';
import { storyStyle } from './story-type';
import { sizeAt } from './type-size';

const { controls, colour } = story;

export interface CoverMove {
  /** What it does, for a screen reader. */
  readonly label: string;
  readonly onPress: () => void;
}

export interface StoryCoverRowProps {
  /** "Read", or "Continue" when a part of it has been read. */
  readonly open: CoverMove & { readonly word: string };
  readonly next: CoverMove;
  /** Absent on the first cover. */
  readonly previous: CoverMove | undefined;
}

function Turn({ icon, move, testID }: { readonly icon: IconName; readonly move: CoverMove; readonly testID: string }) {
  const focus = useFocusRing('onDark');
  return (
    <Pressable
      {...focus.props}
      role="button"
      accessibilityLabel={move.label}
      onPress={move.onPress}
      testID={testID}
      style={[solidControl, styles.turn, focus.style]}
    >
      <Icon name={icon} size={19} color={colour.strong} />
    </Pressable>
  );
}

/** The row at the top of a cover in the feed. A tap on the cover and a swipe do the same; these are for everybody who does neither. */
export function StoryCoverRow({ open, next, previous }: StoryCoverRowProps) {
  const { textScale } = useDisplay();
  const focus = useFocusRing('onDark');
  return (
    <View style={styles.row}>
      <Pressable
        {...focus.props}
        role="button"
        accessibilityLabel={open.label}
        onPress={open.onPress}
        testID="story-cover-read"
        style={[solidControl, styles.open, focus.style]}
      >
        <Icon name="book" size={18} color={colour.strong} />
        <Text
          allowFontScaling={false}
          style={[storyStyle('control', sizeAt('control', textScale)), { color: colour.strong }]}
        >
          {open.word}
        </Text>
      </Pressable>
      <View style={styles.space} />
      {previous === undefined ? null : <Turn icon="arrowUp" move={previous} testID="story-cover-previous" />}
      <Turn icon="arrowDown" move={next} testID="story-cover-next" />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: controls.gap, height: controls.height },
  open: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 15 },
  turn: { width: controls.height, alignItems: 'center', justifyContent: 'center' },
  space: { flex: 1 },
});
