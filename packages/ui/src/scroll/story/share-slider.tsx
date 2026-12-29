import { useCallback, useMemo } from 'react';
import { PanResponder, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { story } from '@knowscroll/design-tokens';
import { useDisplay } from '../../display/display';
import { useFocusRing } from '../../display/focus-ring';
import { textWidth, type StoryFrame } from './frame';
import { shareOpacity } from './looks';
import type { Look, Motion } from './motion';
import { Moving } from './moving';
import type { SharePair } from './shares';
import { sliderInput } from './slider-input';
import { storyStyle } from './story-type';
import { sizeAt } from './type-size';
import { sidewaysOnly } from './web-styles';

const { share: slider, colour } = story;
const GRAB = 7;

/**
 * Between two shares: the reader pulls the yellow knob, and the people in the picture change sides. It stands on the ground line. The
 * picture has already gone from the first share to the second by itself, so nobody has to touch it.
 */
export function ShareSlider({
  pair,
  index,
  frame,
  motion,
}: {
  readonly pair: SharePair;
  readonly index: number;
  readonly frame: StoryFrame;
  readonly motion: Motion;
}) {
  const { textScale } = useDisplay();
  const focus = useFocusRing('onDark');
  const width = frame.beside ? frame.picture.width - story.side.left - story.side.right : textWidth(frame);
  const left = (frame.beside ? 0 : frame.words.left) + story.side.left;
  // The labels grow with the text size, and the track between them gives way.
  const label = sizeAt('minutes', textScale);
  const side = Math.max(slider.labelRoom, Math.round(label * 3.4));
  const track = width - 2 * side;
  // Up and down is reading on: until the finger goes clearly sideways the page may have it, and a finger that only taps goes to the nearer end.
  const tap = useMemo(
    () => ({
      onStartShouldSetResponder: () => true,
      onResponderTerminationRequest: () => true,
      onResponderRelease: ({ nativeEvent }: GestureResponderEvent) =>
        motion.sendShare(nativeEvent.locationX > width / 2 ? 1 : 0),
    }),
    [motion, width],
  );
  // Then the knob has it and keeps it, also when the page asks for a swipe to the next part. React Native keeps the page from scrolling.
  const pull = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, { dx, dy }) => Math.abs(dx) > GRAB && Math.abs(dx) > Math.abs(dy),
        onPanResponderGrant: () => motion.holdShare(),
        onPanResponderMove: (_event, { dx }) => motion.moveShare(track <= 0 ? 0 : dx / track),
        onPanResponderRelease: () => motion.dropShare(),
        onPanResponderTerminationRequest: () => false,
        onPanResponderTerminate: () => motion.dropShare(),
      }),
    [motion, track],
  );

  const boxAt = useCallback(
    (look: Look) => {
      const opacity = shareOpacity(look.position, index);
      return { opacity, y: look.ground + slider.gap, gone: opacity === 0 };
    },
    [index],
  );
  const knobAt = useCallback((look: Look) => ({ opacity: 1, x: look.share * track }), [track]);
  // The mark grows from its left end: a bar scaled about its middle is moved half of what it lost.
  const markAt = useCallback(
    (look: Look) => ({ opacity: 1, scaleX: look.share, x: -((1 - look.share) * track) / 2 }),
    [track],
  );
  const words = [storyStyle('minutes', label), { color: colour.words }];
  return (
    <Moving motion={motion} placeAt={boxAt} pointerEvents="box-none" style={[styles.box, { left, width }]}>
      <View {...pull.panHandlers} style={styles.touch}>
        <View
          {...tap}
          {...focus.props}
          {...sliderInput(motion, pair)}
          testID="story-share"
          style={[styles.touch, sidewaysOnly, focus.style]}
        >
          {/* They take no touch: a tap says where it was in the view that it touched, and that has to be the whole slider. */}
          <View pointerEvents="none" style={styles.labels}>
            <Text allowFontScaling={false} style={words}>
              {pair.from.label}
            </Text>
            <Text allowFontScaling={false} style={words}>
              {pair.to.label}
            </Text>
          </View>
          <View pointerEvents="none" style={[styles.track, { left: side, width: track }]}>
            <Moving motion={motion} placeAt={markAt} style={styles.mark} />
          </View>
          <Moving
            motion={motion}
            placeAt={knobAt}
            pointerEvents="none"
            style={[styles.knob, { left: side - slider.height / 2 }]}
          >
            <View style={styles.dot} />
          </Moving>
        </View>
      </View>
    </Moving>
  );
}

const styles = StyleSheet.create({
  box: { position: 'absolute', top: 0, height: slider.height },
  touch: { flex: 1, justifyContent: 'center' },
  labels: { flexDirection: 'row', justifyContent: 'space-between' },
  track: { position: 'absolute', height: slider.track, borderRadius: 2, backgroundColor: colour.track },
  mark: { flex: 1, borderRadius: 2, backgroundColor: colour.mark },
  knob: {
    position: 'absolute',
    width: slider.height,
    height: slider.height,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: slider.knob,
    height: slider.knob,
    borderRadius: slider.knob / 2,
    backgroundColor: colour.mark,
    boxShadow: `0 0 0 5px ${colour.markGlow}`,
  },
});
