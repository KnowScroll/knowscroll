import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { SwipeArea } from '@knowscroll/ui';

/** Holding a finger still this long on the video opens the feedback menu (P03); the ⋯ is the visible way. */
const LONG_PRESS_MS = 500;
/** A finger that moves further than this is a swipe, not a hold. */
const HOLD_SLOP = 10;

export interface ReelStageProps {
  readonly children: ReactNode;
  /** Web: Space on the focused stage plays or pauses, as the focused play button would. */
  readonly onToggle?: (() => void) | undefined;
  /** The feedback menu (P03): a finger held on the video; on the web also a right-click, Shift+F10 or the menu key. */
  readonly onMenu?: (() => void) | undefined;
}

/** Native: the video itself, where a swipe begins (`ReelSwipe`) and a held finger opens the menu. Player controls are siblings. */
export function ReelStage({ children, onMenu }: ReelStageProps) {
  const hold = useRef<{ timer: ReturnType<typeof setTimeout> | undefined; x: number; y: number }>({
    timer: undefined,
    x: 0,
    y: 0,
  });
  const release = useCallback(() => {
    clearTimeout(hold.current.timer);
    hold.current.timer = undefined;
  }, []);
  useEffect(() => release, [release]);
  const begin = (event: GestureResponderEvent) => {
    release();
    if (onMenu === undefined || event.nativeEvent.touches.length !== 1) return;
    hold.current.x = event.nativeEvent.pageX;
    hold.current.y = event.nativeEvent.pageY;
    hold.current.timer = setTimeout(onMenu, LONG_PRESS_MS);
  };
  const drift = (event: GestureResponderEvent) => {
    if (
      Math.abs(event.nativeEvent.pageX - hold.current.x) > HOLD_SLOP ||
      Math.abs(event.nativeEvent.pageY - hold.current.y) > HOLD_SLOP
    )
      release();
  };
  return (
    <View
      style={styles.stage}
      onTouchStart={begin}
      onTouchMove={drift}
      onTouchEnd={release}
      onTouchCancel={release}
      testID="reel-navigation-stage"
    >
      <SwipeArea>{children}</SwipeArea>
    </View>
  );
}

const styles = StyleSheet.create({ stage: { flex: 1 } });
