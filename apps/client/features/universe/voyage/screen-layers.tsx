/**
 * The new look's screen effects, drawn: what the controller tells the stage every frame (`onMotion`) and when a flight
 * is cut (`onCut`) lands on a few `Animated.Value`s, and the layers read those. A value is set, never put in state, so a
 * frame costs no render: on the web the style is written straight to the element.
 *
 * Two groups, by what they sit over. Over the whole stage, ship included (it is drawn in the canvas), and under the
 * chrome: the vignette and the dark veil of a cut ({@link StageEffects}). Over the scene but under the names: the pale
 * veil of landing, the shades behind the chrome and a friend's tint ({@link SceneEffects}, drawn inside the overlay).
 * None takes a touch and none is read out.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import type { Stop as LadderStop } from './ladder';
import {
  cutStrength,
  CUT_VEIL,
  decayEasing,
  FRIEND_TINT,
  middleOf,
  paleOpacity,
  PALE_VEIL,
  SHADES,
  shadedAt,
  SKY_DARK_HEX,
  tintRadius,
  VIGNETTE,
  vignetteOf,
} from './screen-effects';

/** The native driver runs an animation off the JavaScript thread; the web has none. Read when it starts, not once. */
const native = (): boolean => Platform.OS !== 'web';

/** A soft start and a soft end (the smooth step), for a layer that comes in or goes out with the stop. */
const smoothEase = (progress: number): number => progress * progress * (3 - 2 * progress);

/** Out of reach of assistive technology, and never a touch's target. */
const HIDDEN = {
  'aria-hidden': true,
  importantForAccessibility: 'no-hide-descendants',
  accessibilityElementsHidden: true,
} as const;

/** The values the layers read, and the two calls the controller makes. Stable for the life of the stage. */
export interface ScreenEffects {
  /** 0 to 1: how far the edges of the sky have closed in. */
  readonly thrust: Animated.Value;
  /** The pale veil's opacity, 0 to 0.275. */
  readonly pale: Animated.Value;
  /** The dark veil over a cut, 0 to 1. */
  readonly veil: Animated.Value;
  readonly onMotion: (motion: { readonly thrust: number; readonly entry: number }) => void;
  readonly onCut: (kind: 'skip' | 'cut') => void;
}

/** One set of values for the stage, made once. */
export function useScreenEffects(): ScreenEffects {
  const [values] = useState(() => ({
    thrust: new Animated.Value(0),
    pale: new Animated.Value(0),
    veil: new Animated.Value(0),
  }));
  const last = useRef({ thrust: 0, pale: 0 });
  const lifting = useRef<Animated.CompositeAnimation | null>(null);
  const onMotion = useCallback(
    (motion: { readonly thrust: number; readonly entry: number }) => {
      const pale = paleOpacity(motion.entry);
      // Written only when it moved: at rest the loop runs on and writes nothing.
      if (motion.thrust !== last.current.thrust) {
        last.current.thrust = motion.thrust;
        values.thrust.setValue(motion.thrust);
      }
      if (pale !== last.current.pale) {
        last.current.pale = pale;
        values.pale.setValue(pale);
      }
    },
    [values],
  );
  const onCut = useCallback(
    (kind: 'skip' | 'cut') => {
      lifting.current?.stop();
      values.veil.setValue(cutStrength(kind));
      const lift = Animated.timing(values.veil, {
        toValue: 0,
        duration: CUT_VEIL.seconds * 1000,
        easing: decayEasing(CUT_VEIL.base, CUT_VEIL.seconds),
        useNativeDriver: native(),
      });
      lifting.current = lift;
      lift.start();
    },
    [values],
  );
  useEffect(
    () => () => {
      lifting.current?.stop();
    },
    [],
  );
  return useMemo(() => ({ ...values, onMotion, onCut }), [values, onMotion, onCut]);
}

/**
 * A value that follows `on` (1 or 0) with an ease, and starts where it is: a layer that is there when the screen opens
 * is not faded in. Opacity is not motion, so it eases under reduced motion too.
 */
function useEase(on: boolean, ms: number): Animated.Value {
  const [value] = useState(() => new Animated.Value(on ? 1 : 0));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const ease = Animated.timing(value, {
      toValue: on ? 1 : 0,
      duration: ms,
      easing: smoothEase,
      useNativeDriver: native(),
    });
    ease.start();
    return () => ease.stop();
  }, [on, ms, value]);
  return value;
}

/**
 * Over the whole stage, ship included, and under the rail and the flight line: the edges of the sky closing in with
 * speed (none under reduced motion, where there is no flight and so no thrust), and the dark veil over a cut.
 */
/** React's ids carry colons, which an SVG `url(#…)` reference does not take. */
const svgId = (raw: string): string => raw.replaceAll(/[^a-zA-Z0-9]/g, '');

export function StageEffects({
  effects,
  size,
  desktop,
  reducedMotion,
}: {
  readonly effects: ScreenEffects;
  readonly size: { readonly width: number; readonly height: number };
  readonly desktop: boolean;
  readonly reducedMotion: boolean;
}) {
  const vignette = vignetteOf(size, desktop);
  // An id of its own: your Universe's stage stays mounted under a friend's on the web, and two SVG ids alike collide.
  const gradient = `voyage-vignette-${svgId(useId())}`;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} {...HIDDEN} testID="voyage-effects">
      {reducedMotion ? null : (
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { opacity: effects.thrust }]}
          testID="voyage-vignette"
        >
          <Svg width={size.width} height={size.height}>
            <Defs>
              <RadialGradient
                id={gradient}
                cx={vignette.centreX}
                cy={vignette.centreY}
                r={vignette.outerRadius}
                gradientUnits="userSpaceOnUse"
              >
                <Stop offset={0} stopColor={SKY_DARK_HEX} stopOpacity={0} />
                <Stop offset={vignette.clearShare} stopColor={SKY_DARK_HEX} stopOpacity={0} />
                <Stop offset={1} stopColor={SKY_DARK_HEX} stopOpacity={VIGNETTE.alpha} />
              </RadialGradient>
            </Defs>
            <Rect x={0} y={0} width={size.width} height={size.height} fill={`url(#${gradient})`} />
          </Svg>
        </Animated.View>
      )}
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: SKY_DARK_HEX, opacity: effects.veil }]}
        testID="voyage-cut-veil"
      />
    </View>
  );
}

/**
 * Over the scene and under the names (it is the overlay's first layer): the pale veil of landing on the ground or
 * lifting off it, the shades behind the chrome at the star and beyond, and a friend's tint.
 */
export function SceneEffects({
  effects,
  size,
  stop,
  visitor,
  desktop,
}: {
  readonly effects: ScreenEffects;
  readonly size: { readonly width: number; readonly height: number };
  readonly stop: LadderStop;
  readonly visitor: boolean;
  readonly desktop: boolean;
}) {
  const shade = useEase(shadedAt(stop), SHADES.easeMs);
  const middle = middleOf(size, desktop);
  const ids = `voyage-scene-${svgId(useId())}`;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} {...HIDDEN} testID="voyage-scene-effects">
      {visitor ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="voyage-friend-tint">
          <Svg width={size.width} height={size.height}>
            <Defs>
              <RadialGradient
                id={`${ids}-tint`}
                cx={middle.x}
                cy={middle.y}
                r={tintRadius(size)}
                gradientUnits="userSpaceOnUse"
              >
                <Stop offset={0} stopColor={FRIEND_TINT.colour} stopOpacity={FRIEND_TINT.centre} />
                <Stop offset={1} stopColor={FRIEND_TINT.colour} stopOpacity={FRIEND_TINT.edge} />
              </RadialGradient>
            </Defs>
            <Rect x={0} y={0} width={size.width} height={size.height} fill={`url(#${ids}-tint)`} />
          </Svg>
        </View>
      ) : null}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: shade }]} testID="voyage-shades">
        <Svg width={size.width} height={size.height}>
          <Defs>
            <LinearGradient
              id={`${ids}-top`}
              x1={0}
              y1={0}
              x2={0}
              y2={SHADES.top.height}
              gradientUnits="userSpaceOnUse"
            >
              <Stop offset={0} stopColor={SKY_DARK_HEX} stopOpacity={SHADES.top.alpha} />
              <Stop offset={1} stopColor={SKY_DARK_HEX} stopOpacity={0} />
            </LinearGradient>
            <LinearGradient
              id={`${ids}-bottom`}
              x1={0}
              y1={size.height - SHADES.bottom.height}
              x2={0}
              y2={size.height}
              gradientUnits="userSpaceOnUse"
            >
              <Stop offset={0} stopColor={SKY_DARK_HEX} stopOpacity={0} />
              <Stop offset={1} stopColor={SKY_DARK_HEX} stopOpacity={SHADES.bottom.alpha} />
            </LinearGradient>
          </Defs>
          <Rect x={0} y={0} width={size.width} height={SHADES.top.height} fill={`url(#${ids}-top)`} />
          <Rect
            x={0}
            y={size.height - SHADES.bottom.height}
            width={size.width}
            height={SHADES.bottom.height}
            fill={`url(#${ids}-bottom)`}
          />
        </Svg>
      </Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: PALE_VEIL.colour, opacity: effects.pale }]}
        testID="voyage-pale-veil"
      />
    </View>
  );
}
