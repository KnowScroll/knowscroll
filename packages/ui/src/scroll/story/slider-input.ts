import type { ViewProps } from 'react-native';
import type { Motion } from './motion';
import type { SharePair } from './shares';

/** Native: the slider for a screen reader, which moves it with its own two gestures. */
export function sliderInput(motion: Motion, { from, to }: SharePair): ViewProps {
  return {
    accessible: true,
    accessibilityRole: 'adjustable',
    accessibilityLabel: `From ${from.words} to ${to.words}`,
    accessibilityActions: [{ name: 'increment' }, { name: 'decrement' }],
    onAccessibilityAction: ({ nativeEvent }) => motion.sendShare(nativeEvent.actionName === 'increment' ? 1 : 0),
  };
}
