import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type GestureResponderHandlers,
} from 'react-native';
import type { SwipeDriver } from './driver.types';
import { besideStyle } from './beside-style';
import { pictureOf } from './picture';
import type { Finger, PageEnds, Size } from './swipe';
import { SwipeContext } from './swipe-context';
import type { SwipeFrameProps } from './swipe-frame.types';
import { SwipeWord } from './swipe-word';
import { useArrival, useSwipeDriver } from './use-swipe-driver';

const fingerOf = ({ nativeEvent }: GestureResponderEvent): Finger => ({
  x: nativeEvent.pageX,
  y: nativeEvent.pageY,
  at: nativeEvent.timestamp,
});

interface Room {
  readonly size: Size;
  readonly screenWidth: number;
  readonly ends: PageEnds;
}

function createRoom() {
  let now: Room = { size: { width: 0, height: 0 }, screenWidth: 0, ends: { top: true, end: true } };
  return {
    read: () => now,
    change: (part: Partial<Room>) => {
      now = { ...now, ...part };
    },
  };
}

/** Asks for the finger only once it is a swipe, so taps and the page's own scrolling go on as before. */
function responderFor(driver: SwipeDriver, room: () => Room) {
  const isAlone = ({ nativeEvent }: GestureResponderEvent) => nativeEvent.touches.length <= 1;
  return PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onStartShouldSetPanResponderCapture: (event) => {
      if (isAlone(event)) driver.begin({ ...room(), finger: fingerOf(event), scrollsSideways: false });
      else driver.drop();
      return false;
    },
    // Looks on, and asks for nothing yet: whatever lies deeper in the frame is asked first.
    onMoveShouldSetPanResponderCapture: (event) => {
      if (!isAlone(event)) driver.drop();
      driver.move(fingerOf(event));
      return false;
    },
    onMoveShouldSetPanResponder: driver.isFollowing,
    onPanResponderMove: (event) => {
      if (isAlone(event)) driver.move(fingerOf(event));
      else driver.drop();
    },
    onPanResponderRelease: (event) => driver.release(fingerOf(event)),
    onPanResponderTerminationRequest: () => !driver.isFollowing(),
    onPanResponderTerminate: driver.drop,
    // Something in the page has the finger and keeps it: the slider between two shares.
    onPanResponderReject: driver.drop,
    onShouldBlockNativeResponder: driver.isFollowing,
  }).panHandlers;
}

const AreaContext = createContext<GestureResponderHandlers>({});

/**
 * Android: the same frame, with the phone's own touch events and nothing added to the app. One thing is missing: a page that scrolls
 * takes a finger that goes up or down before JavaScript sees it, so a pull past its end is not a swipe here. Its buttons are.
 */
export function SwipeFrame(props: SwipeFrameProps) {
  const { children, ways, itemKey, startsIn = 'anywhere', holdsPage = false, ground, foot = 0, testID } = props;
  const { width: screenWidth } = useWindowDimensions();
  const [offset] = useState(() => new Animated.ValueXY());
  const [room] = useState(createRoom);
  useLayoutEffect(() => {
    room.change({ screenWidth, ends: { top: !holdsPage, end: !holdsPage } });
  }, [room, screenWidth, holdsPage]);
  const { driver, words, shown } = useSwipeDriver(props);
  const { beside = {} } = props;
  const neighbour = shown === undefined ? undefined : beside[shown];
  const around = useMemo(() => ({ go: driver.go, ways }), [driver, ways]);
  useLayoutEffect(() => {
    driver.place(pictureOf(offset, () => room.read().size));
    return () => offset.removeAllListeners();
  }, [driver, offset, room]);
  useArrival(driver, itemKey);
  const [handlers] = useState(() => responderFor(driver, room.read));
  return (
    <SwipeContext.Provider value={around}>
      <AreaContext.Provider value={handlers}>
        <View
          style={[styles.frame, { backgroundColor: ground }]}
          onLayout={({ nativeEvent: { layout } }) => {
            room.change({ size: { width: layout.width, height: layout.height } });
          }}
          testID={testID}
          {...(startsIn === 'anywhere' ? handlers : {})}
        >
          <Animated.View style={[styles.moving, { transform: offset.getTranslateTransform() }]}>
            {/* Keyed, so that a neighbour that becomes the picture stays the same view: nothing is drawn again. */}
            {[
              <View key={itemKey} style={styles.moving}>
                {children}
              </View>,
              shown === undefined || neighbour === undefined ? null : (
                <View
                  key={neighbour.key}
                  style={besideStyle(shown, neighbour)}
                  pointerEvents="none"
                  aria-hidden
                  importantForAccessibility="no-hide-descendants"
                  testID="swipe-beside"
                >
                  {neighbour.draw()}
                </View>
              ),
            ]}
          </Animated.View>
          <SwipeWord words={words} foot={foot} />
        </View>
      </AreaContext.Provider>
    </SwipeContext.Provider>
  );
}

/** Where the fingers of a frame with `startsIn="area"` count. */
export function SwipeArea({ children }: { readonly children: ReactNode }) {
  const handlers = useContext(AreaContext);
  return (
    <View style={styles.moving} {...handlers}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, minHeight: 0, overflow: 'hidden' },
  moving: { flex: 1, minHeight: 0 },
});
