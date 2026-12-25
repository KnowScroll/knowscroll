import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
  type GestureResponderEvent,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dimension, layer, radius, spacing, universe } from '@knowscroll/design-tokens';
import { IconButton } from '../actions/icon-button';
import { useFocusRing } from '../display/focus-ring';
import { printedSurface } from '../display/printed';
import { dialogHostSemantics, dialogSemantics } from '../display/semantics';
import { FadeIn, SlideIn, useTalkMotion } from '../motion';
import { useTalkTheme } from '../talk/talk-theme';
import { Text } from '../text/text';
import { Scrim } from './bottom-sheet';
import { Departure } from './departure';
import { useOverlayHistory } from './overlay-history';
import { usePageInert } from './page-inert';

/** On a wide window the card keeps this width, in the middle. */
const CARD_WIDTH = 560;
/** The chat stays in sight above the tallest card. */
const ABOVE = 40;
/** Let go after this much and the card closes; a quick flick needs less. */
const FAR = 80;
const FLICK = { distance: 24, speed: 0.5 };

/** Where the card stands in the window. */
export interface CardPlace {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface CardSheetProps {
  readonly visible: boolean;
  /** The card's accessible name. */
  readonly label: string;
  /** Drawn at the top, with a Close button beside it. */
  readonly title?: string | undefined;
  /** Stands in place of a title and, like it, stays while the rest scrolls. */
  readonly head?: ReactNode;
  /** The handle, a flick down, the veil, Esc and Back all call this; the card never enters history. */
  readonly onClose: () => void;
  /** It has left the screen, and on the web the focus is back where it was: another sheet can open now. */
  readonly onGone?: (() => void) | undefined;
  /** Drawn over the card and the veil. It is told where the card stands once that is known. */
  readonly over?: ((card: CardPlace | undefined) => ReactNode) | undefined;
  readonly children?: ReactNode;
  /** Stays under what scrolls: the one button of a card with a long list. */
  readonly foot?: ReactNode;
  readonly testID: string;
}

const pageY = (event: GestureResponderEvent): number | undefined =>
  (event.nativeEvent.touches as unknown as ArrayLike<{ pageY: number }> | undefined)?.[0]?.pageY;

/**
 * A sheet of Talk (D-505): a paper card that slides up over the chat, which dims behind it. It slides away the same way,
 * so it stays on the screen until it has left. It is an overlay and not a route, like `BottomSheet`: closing it returns
 * to exactly where the person was. A finger can pull it down by its top; what is under its head scrolls when it is long.
 */
export function CardSheet({
  visible,
  label,
  title,
  head,
  onClose,
  onGone,
  over,
  children,
  foot,
  testID,
}: CardSheetProps) {
  const theme = useTalkTheme();
  const { timing } = useTalkMotion();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const focus = useFocusRing('onLight');
  const [present, setPresent] = useState(visible);
  if (visible && !present) setPresent(true);
  const [height, setHeight] = useState<number>();
  useOverlayHistory(visible, onClose);
  usePageInert(present);

  /** How far a finger has pulled it down. */
  const pulled = useSharedValue(0);
  const pull = useRef<{ from: number; at: number; by: number } | undefined>(undefined);
  useEffect(() => {
    if (visible) pulled.set(withTiming(0, timing('slide')));
  }, [pulled, timing, visible]);
  const letGo = () => {
    const last = pull.current;
    pull.current = undefined;
    if (last === undefined || last.by <= 0) return;
    const quick = last.by > FLICK.distance && last.by / Math.max(1, Date.now() - last.at) > FLICK.speed;
    if (last.by > FAR || quick) onClose();
    else pulled.set(withTiming(0, timing('slide')));
  };
  const pulledDown = useAnimatedStyle(() => ({ transform: [{ translateY: pulled.get() }] }));

  const bottom = 26 + insets.bottom;
  const width = Math.min(windowWidth, CARD_WIDTH);
  const place =
    height === undefined ? undefined : { x: (windowWidth - width) / 2, y: windowHeight - height, width, height };
  return (
    <Modal
      visible={present}
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
      testID={`${testID}-modal`}
      {...dialogHostSemantics(label)}
    >
      <View style={styles.window} pointerEvents={visible ? 'auto' : 'none'}>
        <Departure leaving={!visible} onGone={onGone} />
        <FadeIn show={visible} style={[styles.everywhere, { backgroundColor: theme.dim }, blur]}>
          {null}
        </FadeIn>
        <Scrim clear onPress={onClose} testID={`${testID}-scrim`} />
        <SlideIn
          from="bottom"
          show={visible}
          distance={height ?? windowHeight}
          onGone={() => setPresent(false)}
          style={[styles.place, { width }]}
        >
          <Animated.View
            testID={`${testID}-paper`}
            onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
            style={[styles.paper, { maxHeight: windowHeight - insets.top - ABOVE }, pulledDown]}
          >
            <View testID={testID} style={styles.inside} {...dialogSemantics(label)} {...printedSurface()}>
              <View
                testID={`${testID}-drag`}
                style={[styles.drag, noPageScroll]}
                onTouchStart={(event) => {
                  const from = pageY(event);
                  pull.current = from === undefined ? undefined : { from, at: Date.now(), by: 0 };
                }}
                onTouchMove={(event) => {
                  const now = pageY(event);
                  if (pull.current === undefined || now === undefined) return;
                  pull.current.by = Math.max(0, now - pull.current.from);
                  pulled.set(pull.current.by);
                }}
                onTouchEnd={letGo}
                onTouchCancel={() => {
                  pull.current = undefined;
                  pulled.set(withTiming(0, timing('slide')));
                }}
              >
                <View style={styles.grabRow} aria-hidden>
                  <View style={styles.grab} />
                </View>
                {title === undefined ? (
                  <Pressable
                    {...focus.props}
                    accessibilityRole="button"
                    accessibilityLabel="Close"
                    onPress={onClose}
                    style={[styles.handle, focus.style]}
                  />
                ) : null}
                {title === undefined ? (
                  head
                ) : (
                  <View style={styles.titleRow}>
                    <View style={styles.title}>
                      <Text variant="heading" heading={2} color={universe.ink}>
                        {title}
                      </Text>
                    </View>
                    <IconButton icon="close" label="Close" size={44} onPress={onClose} />
                  </View>
                )}
              </View>
              <ScrollView
                style={styles.rest}
                contentContainerStyle={{ paddingBottom: foot === undefined ? bottom : spacing[2] }}
                keyboardShouldPersistTaps="handled"
                testID={`${testID}-rest`}
              >
                {children}
              </ScrollView>
              {foot === undefined ? null : (
                <View style={[styles.foot, { paddingBottom: bottom }]} testID={`${testID}-foot`}>
                  {foot}
                </View>
              )}
            </View>
          </Animated.View>
        </SlideIn>
        {over === undefined ? null : (
          <View style={[styles.everywhere, styles.over]} pointerEvents="none">
            {over(place)}
          </View>
        )}
      </View>
    </Modal>
  );
}

const web = (style: object): ViewStyle | null => (Platform.OS === 'web' ? style : null);
/** The web blurs the chat a little under the veil; on a phone the veil alone is drawn. */
const blur = web({ backdropFilter: 'blur(3px)' });
/** On the web a pull on the card's top must not pull the page. */
const noPageScroll = web({ touchAction: 'none' });

const styles = StyleSheet.create({
  window: { flex: 1, justifyContent: 'flex-end' },
  everywhere: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  over: { zIndex: layer.sheet + 1 },
  place: { alignSelf: 'center', zIndex: layer.sheet },
  paper: {
    backgroundColor: universe.paper,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    boxShadow: '0px -10px 40px 0px rgba(0,0,0,0.35)',
  },
  inside: { flexShrink: 1 },
  drag: { paddingHorizontal: spacing[5], paddingBottom: spacing[1] },
  grabRow: { height: 24, paddingTop: 10, alignItems: 'center' },
  /** Over the bar and a little of the head, big enough for a finger: the web has no `hitSlop`. */
  handle: {
    position: 'absolute',
    top: 0,
    zIndex: 1,
    alignSelf: 'center',
    width: 96,
    height: 44,
    borderRadius: radius.md,
  },
  grab: {
    width: dimension.grabHandle.width,
    height: dimension.grabHandle.height,
    borderRadius: dimension.grabHandle.radius,
    backgroundColor: 'rgba(21,48,42,0.18)',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing[3], marginTop: 5 },
  title: { flex: 1 },
  rest: { flexGrow: 0, flexShrink: 1, paddingHorizontal: spacing[5] },
  foot: { paddingTop: spacing[2], paddingHorizontal: spacing[5] },
});
