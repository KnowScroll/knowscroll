/** The flight line: where the camera is flying to, said once, and the tap that skips the flight. */
import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { space, spacing } from '@knowscroll/design-tokens';
import { Text } from '@knowscroll/ui';
import type { UniverseView } from '../universe-layout';
import { HIDDEN } from './hidden-from-readers';
import { FLIGHT_LINE_TOP } from './label-bands';
import { DESKTOP_WIDTH } from './stage-room';
import { useSideInsets } from './use-side-insets';

/** Where a flight to `view` goes, as the flight line says it. A visitor's whole universe is their friend's, not theirs. */
export const destinationOf = (
  view: UniverseView,
  visitor: boolean,
  outer: boolean,
  web: boolean,
  hasWeb: boolean,
  group: string | null,
): string => {
  if (view.kind === 'universe')
    return visitor
      ? 'the whole universe'
      : outer
        ? 'beyond your universe'
        : web
          ? 'your whole universe'
          : group !== null
            ? group
            : hasWeb
              ? 'your first stars'
              : 'your universe';
  if (view.kind === 'system') return view.system.label;
  return view.selectedRegion?.label ?? view.planet.label;
};

/**
 * While the camera flies (`to` is where; null between flights): one line saying where it is going, read out once, and a
 * tap anywhere skips to the end of the flight (the prototype's `skip`). The places are moving under the finger then, so
 * a tap is never taken for one of them. The tap target is named by the line itself, which is all a person sees of it.
 *
 * The tap target stays mounted between flights, letting every touch through and hidden from assistive technology. A
 * browser sends the rest of a touch to the element it started on: had the target gone on landing, fingers that came
 * down during a flight (a second pinch, a grab at the ship) would never be heard to move or lift again.
 */
export function FlightLine({
  to,
  skippable,
  size,
  reducedMotion,
  onSkip,
}: {
  readonly to: string | null;
  /** A flight is under way, so a tap skips it. Before it (a ship being drawn into a place) the line only says where. */
  readonly skippable: boolean;
  readonly size: { readonly width: number; readonly height: number };
  readonly reducedMotion: boolean;
  readonly onSkip: () => void;
}) {
  const top = size.width >= DESKTOP_WIDTH ? size.height * FLIGHT_LINE_TOP.desktopShare : FLIGHT_LINE_TOP.phone;
  // The line stands inside a notch or cutout at either side.
  const insets = useSideInsets();
  const line = to === null ? null : `Going to ${to}`;
  // The line comes in with the flight and fades as the ship arrives, instead of vanishing: the words stay while they fade.
  const written = useFadingLine(line, reducedMotion);
  // What the line says is the same from a ship's fall to the flight: the live region holds only that, so a screen reader
  // hears it once. "Tap to skip" is a hint that is true only in a flight, so it stands outside the region, beside the words.
  const [hinted, setHinted] = useState(skippable);
  if (line !== null && skippable !== hinted) setHinted(skippable);
  const skipLabel = to === null ? undefined : skippable ? `${line ?? ''} · tap to skip` : undefined;
  return (
    <>
      {/* Never in the keyboard's tab order: between flights it is invisible, and during one focus on it would fall to the
      page on landing (React Native Web's Pressable makes itself a tab stop unless told `tabIndex={-1}`; `focusable` alone
      is ignored). Its role never changes: on the web the role picks the element, and a new element is the one thing
      the target must not become. */}
      <Pressable
        style={StyleSheet.absoluteFill}
        pointerEvents={line === null || !skippable ? 'none' : 'auto'}
        focusable={false}
        tabIndex={-1}
        accessibilityRole="button"
        {...(skipLabel === undefined ? HIDDEN : { accessibilityLabel: skipLabel })}
        onPress={line === null || !skippable ? undefined : onSkip}
        testID="voyage-skip"
      />
      <View
        pointerEvents="none"
        style={[
          styles.flightLine,
          styles.flightWords,
          { top, left: spacing[4] + insets.left, right: spacing[4] + insets.right },
        ]}
        testID="voyage-flight-line"
      >
        {/* Always there, so a screen reader hears the line when it appears, once; empty between flights. */}
        <View accessibilityLiveRegion="polite">
          {written.text === null ? null : (
            <Animated.View style={{ opacity: written.opacity }}>
              <Text variant="label" color={space.label} align="center" testID="voyage-flight">
                {written.text}
              </Text>
            </Animated.View>
          )}
        </View>
        {written.text !== null && hinted ? (
          <Animated.View style={{ opacity: written.opacity }} {...HIDDEN}>
            <Text variant="label" color={space.label} align="center">
              {' · tap to skip'}
            </Text>
          </Animated.View>
        ) : null}
      </View>
    </>
  );
}

/** How long the flight line takes to come in, and to go as the ship arrives. */
const LINE_IN_MS = 160;
const LINE_OUT_MS = 480;

/**
 * The words of the flight line and how much of them shows: they come in when a flight starts and are kept while they fade
 * out after it ends. Under reduced motion they are there while the flight is and gone with it.
 */
function useFadingLine(line: string | null, reducedMotion: boolean): { text: string | null; opacity: Animated.Value } {
  const [opacity] = useState(() => new Animated.Value(0));
  const [kept, setKept] = useState<string | null>(line);
  // The newest words are kept for the fade after the flight. Set while rendering, as React asks for a value worked out from
  // the props.
  if (line !== null && line !== kept) setKept(line);
  useEffect(() => {
    if (line !== null) {
      if (reducedMotion) opacity.setValue(1);
      else Animated.timing(opacity, { toValue: 1, duration: LINE_IN_MS, useNativeDriver: false }).start();
      return;
    }
    if (reducedMotion) {
      opacity.setValue(0);
      return;
    }
    const out = Animated.timing(opacity, { toValue: 0, duration: LINE_OUT_MS, useNativeDriver: false });
    out.start(({ finished }) => {
      if (finished) setKept(null);
    });
    return () => out.stop();
  }, [line, reducedMotion, opacity]);
  return { text: line ?? (reducedMotion ? null : kept), opacity };
}

const styles = StyleSheet.create({
  flightLine: { position: 'absolute', left: spacing[4], right: spacing[4] },
  flightWords: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
});
