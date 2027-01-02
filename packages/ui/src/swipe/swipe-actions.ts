import type { AccessibilityActionEvent, AccessibilityActionInfo } from 'react-native';
import { useSwipe } from './swipe-context';
import type { Way } from './ways';

const WAYS: readonly Way[] = ['up', 'down', 'left', 'right'];

interface SwipeActions {
  readonly accessibilityActions?: readonly AccessibilityActionInfo[];
  readonly onAccessibilityAction?: (event: AccessibilityActionEvent) => void;
}

/**
 * Android: every direction that leads somewhere as an action of TalkBack, because TalkBack keeps the swipes for itself. For the control
 * that fills the frame.
 */
export function useSwipeActions(): SwipeActions {
  const around = useSwipe();
  if (around === undefined) return {};
  const { ways, go } = around;
  return {
    accessibilityActions: WAYS.filter((way) => ways[way].move !== undefined).map((way) => ({
      name: way,
      label: ways[way].word,
    })),
    onAccessibilityAction: ({ nativeEvent }) => {
      const way = WAYS.find((each) => each === nativeEvent.actionName);
      if (way !== undefined) go(way);
    },
  };
}
