import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { story } from '@knowscroll/design-tokens';
import type { StoryFrame } from './frame';
import type { Look, Motion } from './motion';
import { Moving } from './moving';

const { controls, colour } = story;
const SLIDE_MS = 180;
/** They slide this far as they fade, and no further: a browser scrolls the page to a control that takes the focus outside the screen. */
const AWAY = controls.inset;

/** 0 when the controls are away, 1 when they are there. */
function useShown(shown: boolean, still: boolean): Animated.Value {
  const [value] = useState(() => new Animated.Value(shown ? 1 : 0));
  useEffect(() => {
    const animation = Animated.timing(value, {
      toValue: shown ? 1 : 0,
      duration: still ? 0 : SLIDE_MS,
      useNativeDriver: false,
    });
    animation.start();
    return () => animation.stop();
  }, [value, shown, still]);
  return value;
}

/**
 * The two rows of controls over the page. They step back while the reader goes on and come when they are wanted. Out of sight they can
 * still be reached with the Tab key and by a screen reader, and taking the focus brings them back.
 */
export function ControlsLayer({
  shown,
  still,
  top,
  actions,
  insets,
  frame,
  motion,
  onWanted,
}: {
  readonly shown: boolean;
  readonly still: boolean;
  readonly top: ReactNode;
  readonly actions: ReactNode;
  readonly insets: { readonly top: number; readonly bottom: number };
  readonly frame: StoryFrame;
  readonly motion: Motion;
  readonly onWanted: () => void;
}) {
  const there = useShown(shown, still);
  const lifted = useCallback(
    (look: Look) => ({ opacity: 1, y: -Math.max(0, look.peeked - insets.bottom) }),
    [insets.bottom],
  );
  const progressAt = useCallback(({ read }: Look) => ({ opacity: read === 1 ? 0 : 1, scaleX: read }), []);
  const slide = (from: number) => ({
    opacity: there,
    transform: [{ translateY: there.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }],
  });
  const over = shown ? 'box-none' : 'none';
  return (
    <>
      <Moving
        motion={motion}
        placeAt={progressAt}
        pointerEvents="none"
        style={[styles.progress, { top: insets.top }]}
      />
      <Animated.View
        pointerEvents={over}
        onFocus={onWanted}
        testID="story-top"
        style={[styles.up, { top: insets.top + controls.inset }, slide(-AWAY)]}
      >
        {/* Above the words the picture covers what has been read. Beside it, tall words run on under the row. */}
        {frame.beside ? (
          <View
            pointerEvents="none"
            style={[
              styles.upGround,
              { left: frame.words.left - controls.inset, width: frame.words.width, top: -controls.inset - insets.top },
            ]}
          />
        ) : null}
        {top}
      </Animated.View>
      <Moving
        motion={motion}
        placeAt={lifted}
        pointerEvents="box-none"
        style={[styles.down, frame.beside ? { left: frame.words.left, width: frame.words.width } : styles.across]}
      >
        <Animated.View pointerEvents={over} onFocus={onWanted} testID="story-actions" style={slide(AWAY)}>
          <View pointerEvents="none" style={styles.ground} />
          <View style={{ paddingHorizontal: controls.inset, paddingBottom: controls.inset + insets.bottom }}>
            {actions}
          </View>
        </Animated.View>
      </Moving>
    </>
  );
}

const styles = StyleSheet.create({
  progress: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: story.progress,
    zIndex: 6,
    backgroundColor: colour.mark,
    transformOrigin: 'left',
  },
  up: { position: 'absolute', left: controls.inset, right: controls.inset, zIndex: 7 },
  down: { position: 'absolute', bottom: 0, zIndex: 7 },
  across: { left: 0, right: 0 },
  upGround: { position: 'absolute', bottom: -controls.gap, backgroundColor: colour.ground },
  // Words that run on under the row are not seen beside it.
  ground: { position: 'absolute', left: 0, right: 0, top: -controls.gap, bottom: 0, backgroundColor: colour.ground },
});
