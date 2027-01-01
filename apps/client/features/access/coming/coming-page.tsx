import { useIsFocused, useFocusEffect, useRouter } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { layout, space, spacing } from '@knowscroll/design-tokens';
import { Button, Text, useDisplay } from '@knowscroll/ui';
import { useDocumentTitle } from '../../../platform/document-title';
import { usesRail } from '../../shell/app-navigation';
import { useAppActive } from '../../universe/space/use-app-active';
import { Drawing } from './drawing';
import { createLight } from './light';
import { SCENES, veil, type SceneName } from './scenes';

const WORDS_GO_MS = 500;
const PAGE_GOES_MS = 800;

export type ComingWay = '/explore' | '/conversations' | `/scroll/${string}`;

export interface ComingPageProps {
  readonly scene: SceneName;
  readonly title: string;
  readonly line?: string | undefined;
  /** The one button; absent for the moment in which it is not known where it leads. */
  readonly go?: { readonly label: string; readonly href: ComingWay } | undefined;
  /** The feature was switched on while the page is open: the light comes in. */
  readonly open: boolean;
  /** The light is in: the real screen can be put under the page. */
  readonly onIn: () => void;
  /** The page has faded and can go. */
  readonly onGone: () => void;
}

/**
 * A part of the app that is on its way (feature control, D-522): one living drawing whose light the finger moves, a title, a line and
 * one button. It moves only while it is looked at. With reduced motion it is a still picture and the change is direct.
 */
export function ComingPage({ scene, title, line, go, open, onIn, onGone }: ComingPageProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { breakpoint, reducedMotion } = useDisplay();
  const railed = usesRail(breakpoint);
  const looked = useIsFocused();
  const active = useAppActive();
  const [light] = useState(createLight);
  const [wide, setWide] = useState(1);
  const words = useSharedValue(1);
  const page = useSharedValue(1);
  useDocumentTitle(title);
  useFocusEffect(useCallback(() => setStatusBarStyle('light'), []));

  useEffect(() => {
    if (!open) return undefined;
    if (reducedMotion) {
      onIn();
      onGone();
      return undefined;
    }
    let gone: ReturnType<typeof setTimeout> | undefined;
    words.set(withTiming(0, { duration: WORDS_GO_MS }));
    light.comeIn(() => {
      onIn();
      page.set(withTiming(0, { duration: PAGE_GOES_MS }));
      gone = setTimeout(onGone, PAGE_GOES_MS);
    });
    return () => {
      // Switched off again: the page is whole again, also when nobody looked at it meanwhile.
      clearTimeout(gone);
      light.goBack();
      words.set(1);
      page.set(1);
    };
  }, [open, reducedMotion, light, words, page, onIn, onGone]);

  const draw = useCallback(
    (seconds: number, width: number, height: number) => {
      const moment = { width, height, ...light.step(seconds) };
      return [...SCENES[scene](moment), veil(moment)];
    },
    [light, scene],
  );
  const pull = ({ nativeEvent }: GestureResponderEvent) => light.hold((nativeEvent.locationX / wide - 0.5) * 2.4);
  const pageStyle = useAnimatedStyle(() => ({ opacity: page.value }));
  const wordsStyle = useAnimatedStyle(() => ({
    opacity: words.value,
    transform: [{ translateY: (1 - words.value) * 16 }],
  }));
  return (
    <Animated.View
      role="main"
      style={[StyleSheet.absoluteFill, styles.page, pageStyle]}
      pointerEvents={open ? 'none' : 'auto'}
      testID={`coming-${scene}`}
    >
      <View
        style={[StyleSheet.absoluteFill, styles.held]}
        onLayout={({ nativeEvent }) => setWide(nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={pull}
        onResponderMove={pull}
        onResponderRelease={light.letGo}
        onResponderTerminate={light.letGo}
      >
        <Drawing draw={draw} running={looked && active && !reducedMotion} />
      </View>
      <Animated.View
        pointerEvents="box-none"
        testID={`coming-${scene}-words`}
        style={[
          styles.words,
          { bottom: insets.bottom + (railed ? spacing[12] : layout.tabBarSlot + spacing[2]) },
          wordsStyle,
        ]}
      >
        <Text variant="page" color={space.label} heading={1} style={railed ? undefined : styles.title}>
          {title}
        </Text>
        {line === undefined ? null : (
          <Text variant="bubble" color={space.label2} style={styles.line}>
            {line}
          </Text>
        )}
        {go === undefined ? null : (
          <View style={styles.go}>
            <Button
              label={go.label}
              variant="space"
              role="link"
              href={go.href}
              onPress={() => router.navigate(go.href)}
            />
          </View>
        )}
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  page: { backgroundColor: space.s0, overflow: 'hidden' },
  // The finger moves the light, not the page.
  held: { touchAction: 'none' },
  words: { position: 'absolute', left: 26, right: 26, pointerEvents: 'box-none' },
  // Narrow enough that no title leaves one word alone on its second line.
  title: { maxWidth: 280 },
  line: { marginTop: spacing[3], maxWidth: 308 },
  go: { marginTop: spacing[5], alignSelf: 'flex-start' },
});
