import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Defs, G, Path, Polygon, RadialGradient, Stop } from 'react-native-svg';
import { useRouter } from 'expo-router';
import { highlightRing, layout, space, spacing, target } from '@knowscroll/design-tokens';
import { Text, useFocusRing } from '@knowscroll/ui';
import { CORE_COLOURS, seamOpacity, seamPath } from './core-look';
import { SPECK_PERIOD_MS, SPECKS, speckColour, speckFrames, speckRadius, speckStill } from './core-dust';
import {
  coreCentre,
  coreRadius,
  SPARK_COUNT,
  SPARK_RADIUS,
  sparkHomes,
  type Point,
  type StageSize,
} from './empty-sky-layout';
import { DRIFT_PERIOD_MS, driftFrames, SPARK_PHASES, sparkPoints, type Keyframes } from './spark-drift';
import { SparkSheet } from './spark-sheet';

/**
 * The words under the sky. The first two are the plain empty screen's own (the first-open film's seam shows them too);
 * the third points at the sparks, and says nothing counted that is not on screen: there are always three.
 */
export const EMPTY_TITLE = 'Your universe starts quiet.';
export const EMPTY_LINE = 'It takes shape from what you watch and read.';
export const EMPTY_NUDGE = 'Three sparks are drifting nearby: tap one.';
/** What each spark is called for a screen reader. The three are alike: none has a title yet. */
export const SPARK_NAME = 'A spark';

/** Out of reach of assistive technology: the core is only a picture. */
const HIDDEN = {
  'aria-hidden': true,
  importantForAccessibility: 'no-hide-descendants',
  accessibilityElementsHidden: true,
} as const;

/** A native animation runs on the UI thread; the web has none. */
const NATIVE = Platform.OS !== 'web';
const linearly = (turn: number): number => turn;

/** A clock that counts 0 to 1 once every `period` ms while `running`; none while it is not (reduced motion draws a still frame). */
function useClock(period: number, running: boolean): Animated.Value | null {
  const [clock] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!running) return;
    const loop = Animated.loop(
      Animated.timing(clock, { toValue: 1, duration: period, easing: linearly, useNativeDriver: NATIVE }),
    );
    loop.start();
    return () => {
      loop.stop();
      clock.setValue(0);
    };
  }, [clock, period, running]);
  return running ? clock : null;
}

const follow = (
  clock: Animated.Value | null,
  frames: Keyframes,
  still: number,
): Animated.AnimatedInterpolation<number> | number =>
  clock === null
    ? still
    : clock.interpolate({ inputRange: [...frames.inputRange], outputRange: [...frames.outputRange] });

/** The core's seams breathe a little: lit a touch brighter and dimmer than at rest, once a turn. */
const SEAM_BREATH: Keyframes = {
  inputRange: [0, 0.5, 1],
  outputRange: [0.75, 1, 0.75],
};

/** The glow behind the core and the halo round it reach this many radii out; the picture is a square twice that. */
const REACH = 2.6;

/**
 * The sleeping core: a dark, quiet sphere with a little light leaking along some of its seams, and a faint cool halo.
 * Only a picture: it has no name, no count, no touch, and is hidden from assistive technology. Drawn flat over the
 * canvas at the middle of the universe, as the stations are, so the camera's turning never moves it off its place.
 */
function Core({
  centre,
  radius,
  clock,
}: {
  readonly centre: Point;
  readonly radius: number;
  readonly clock: Animated.Value | null;
}) {
  const side = radius * REACH * 2;
  const faint = useMemo(() => seamPath(radius, 0, 0.45), [radius]);
  const lit = useMemo(() => seamPath(radius, 0.45, 1.01), [radius]);
  const breath = follow(clock, SEAM_BREATH, 1);
  const half = side / 2;
  const sphere = (
    <>
      <Circle cx={half} cy={half} r={radius * REACH} fill="url(#core-halo)" />
      <Circle cx={half} cy={half} r={radius} fill="url(#core-body)" />
      <Circle cx={half} cy={half} r={radius} fill="url(#core-rim)" />
    </>
  );
  return (
    <View
      pointerEvents="none"
      {...HIDDEN}
      testID="universe-empty-core"
      style={[styles.picture, { left: centre.x - half, top: centre.y - half, width: side, height: side }]}
    >
      <Svg width={side} height={side}>
        <Defs>
          <RadialGradient id="core-halo" cx="50%" cy="50%" r="50%">
            <Stop offset={`${String(Math.round(100 / REACH))}%`} stopColor={CORE_COLOURS.halo} stopOpacity={0.16} />
            <Stop offset="100%" stopColor={CORE_COLOURS.halo} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="core-body" cx="50%" cy="50%" r="50%" fx="36%" fy="30%">
            <Stop offset="0%" stopColor={CORE_COLOURS.lit} />
            <Stop offset="55%" stopColor={CORE_COLOURS.body} />
            <Stop offset="100%" stopColor={CORE_COLOURS.dark} />
          </RadialGradient>
          <RadialGradient id="core-rim" cx="50%" cy="50%" r="50%">
            <Stop offset="86%" stopColor={CORE_COLOURS.rim} stopOpacity={0} />
            <Stop offset="100%" stopColor={CORE_COLOURS.rim} stopOpacity={0.42} />
          </RadialGradient>
        </Defs>
        {sphere}
        <G transform={`translate(${String(half)} ${String(half)})`}>
          {/* The plates' grooves: dark lines in every seam, so the sphere reads as plated even with no light in them. */}
          <Path d={faint + lit} stroke={CORE_COLOURS.groove} strokeWidth={1.6} strokeOpacity={0.7} fill="none" />
        </G>
      </Svg>
      {/* The light in the seams, breathing very slowly: faint in most, a little more in some. */}
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: breath }]}>
        <Svg width={side} height={side}>
          <G
            transform={`translate(${String(half)} ${String(half)})`}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <Path d={faint} stroke={CORE_COLOURS.seam} strokeWidth={1} strokeOpacity={seamOpacity(0.15)} />
            <Path d={lit} stroke={CORE_COLOURS.seam} strokeWidth={3.2} strokeOpacity={0.09} />
            <Path d={lit} stroke={CORE_COLOURS.seam} strokeWidth={1.2} strokeOpacity={seamOpacity(0.85)} />
          </G>
        </Svg>
      </Animated.View>
    </View>
  );
}

/** The warm glow round a core where dust gathers (the prototype's `energy` glow), at its peak opacity. */
const STIRRING_GLOW = 0.1;

/**
 * Dust drifting into the core once it has begun to gather (`core-dust.ts`): specks on five arms, falling in and fading,
 * and a faint warm glow. Only a picture, hidden from assistive technology; under reduced motion the specks stand still.
 */
function Stirring({
  centre,
  radius,
  clock,
}: {
  readonly centre: Point;
  readonly radius: number;
  readonly clock: Animated.Value | null;
}) {
  const reach = radius * 8;
  const dot = speckRadius(radius);
  const specks = useMemo(
    () =>
      Array.from({ length: SPECKS }, (_, index) => ({
        index,
        x: speckFrames(index, radius, 'x'),
        y: speckFrames(index, radius, 'y'),
        opacity: speckFrames(index, radius, 'opacity'),
        still: speckStill(index, radius),
      })),
    [radius],
  );
  return (
    <View
      pointerEvents="none"
      {...HIDDEN}
      testID="universe-empty-dust"
      style={[styles.picture, { left: centre.x - reach, top: centre.y - reach, width: reach * 2, height: reach * 2 }]}
    >
      <Svg width={reach * 2} height={reach * 2} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="core-stirring" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor={CORE_COLOURS.seam} stopOpacity={STIRRING_GLOW} />
            <Stop offset="100%" stopColor={CORE_COLOURS.seam} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={reach} cy={reach} r={radius * 2.9} fill="url(#core-stirring)" />
      </Svg>
      {specks.map((speck) => (
        <Animated.View
          key={speck.index}
          style={[
            styles.speck,
            {
              left: reach - dot,
              top: reach - dot,
              width: dot * 2,
              height: dot * 2,
              borderRadius: dot,
              backgroundColor: speckColour(speck.index),
              opacity: follow(clock, speck.opacity, speck.still.opacity),
              transform: [
                { translateX: follow(clock, speck.x, speck.still.x) },
                { translateY: follow(clock, speck.y, speck.still.y) },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

/** The picture of a spark is a square this many glyph radii a side, so its glow is never cut flat at the edge. */
const SPARK_BOX = 9;

/**
 * One spark: an eight-pointed cream star with a yellow glow, drifting a little and breathing. Its tap target is the
 * 48 point button on top, named "A spark"; the drawing under it is decoration. A tap hands the spark's index to the screen.
 */
function Spark({
  index,
  home,
  clock,
  selected,
  onPress,
  buttonRef,
}: {
  readonly index: number;
  readonly home: Point;
  readonly clock: Animated.Value | null;
  readonly selected: boolean;
  readonly onPress: () => void;
  readonly buttonRef: (node: ComponentRef<typeof Pressable> | null) => void;
}) {
  const focus = useFocusRing('onDark');
  const phase = SPARK_PHASES[index] ?? 0;
  const side = SPARK_RADIUS * SPARK_BOX;
  const x = follow(clock, driftFrames(phase, 'dx'), 0);
  const y = follow(clock, driftFrames(phase, 'dy'), 0);
  const scale = follow(clock, driftFrames(phase, 'scale'), 1);
  const glow = follow(clock, driftFrames(phase, 'glow'), 1);
  const gradient = `spark-glow-${String(index)}`;
  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.picture,
        {
          left: home.x - side / 2,
          top: home.y - side / 2,
          width: side,
          height: side,
          transform: [{ translateX: x }, { translateY: y }, { scale }],
        },
      ]}
    >
      <Animated.View pointerEvents="none" {...HIDDEN} style={[StyleSheet.absoluteFill, { opacity: glow }]}>
        <Svg width={side} height={side}>
          <Defs>
            <RadialGradient id={gradient} cx="50%" cy="50%" r="50%">
              <Stop offset="0%" stopColor="#FFE44D" stopOpacity={0.55} />
              <Stop offset="35%" stopColor="#FFD24D" stopOpacity={0.2} />
              <Stop offset="100%" stopColor="#FFD24D" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={side / 2} cy={side / 2} r={side / 2} fill={`url(#${gradient})`} />
        </Svg>
      </Animated.View>
      <View pointerEvents="none" {...HIDDEN} style={StyleSheet.absoluteFill}>
        <Svg width={side} height={side}>
          <G transform={`translate(${String(side / 2)} ${String(side / 2)})`}>
            <Polygon points={sparkPoints(SPARK_RADIUS)} fill="#FFFDF2" />
            {selected ? (
              <Circle r={SPARK_RADIUS * 1.9} fill="none" stroke={highlightRing.color} strokeWidth={2} />
            ) : null}
          </G>
        </Svg>
      </View>
      <Pressable
        ref={buttonRef}
        testID={`universe-spark-${String(index)}`}
        accessibilityRole="button"
        accessibilityLabel={SPARK_NAME}
        accessibilityState={{ expanded: selected }}
        onPress={onPress}
        {...focus.props}
        style={[
          styles.target,
          {
            left: (side - target.comfortable) / 2,
            top: (side - target.comfortable) / 2,
            width: target.comfortable,
            height: target.comfortable,
            borderRadius: target.comfortable / 2,
          },
          focus.style,
        ]}
      />
    </Animated.View>
  );
}

/**
 * The empty universe in the new look (Round 7.3, state "a core"): over the voyage's own sky and its parked ship, a
 * sleeping core at the middle and three sparks drifting near it, and the two quiet sentences below. The sparks are
 * unnamed lights for now: a tap opens a sheet that says what a spark is, and its one button goes to Explore, where a
 * read begins. Nothing is read or written here: the sky is the universe's, the sparks carry no data, and Open is only
 * a navigation.
 *
 * It is drawn flat over the canvas (react-native-svg, as the room stations are) rather than as a body in the scene: the
 * core and sparks are fixed on the screen at the point the whole-universe stop holds, so turning the sky never moves
 * them, and the scene needs no body for a universe with no places. With reduced motion nothing moves: a still frame.
 */
export function EmptySky({
  reducedMotion,
  bottomInset,
  hidden = false,
  stirring = false,
  quiet = false,
  onSparkOpen,
  onExplore,
}: {
  readonly reducedMotion: boolean;
  /** Dust has begun to gather (a dust cue, no star yet): the core stirs. Never says how much. */
  readonly stirring?: boolean;
  /**
   * Something of the screen's own stands where the sentences are (the dust's note, your ship's sheet): the sentences step
   * aside for it, and an open spark's sheet closes, so two sheets never stack.
   */
  readonly quiet?: boolean;
  /** A spark's sheet opened: the screen puts its own sheet away. */
  readonly onSparkOpen?: () => void;
  /** How far up from the stage's bottom the words stand: clear of the tab bar. */
  readonly bottomInset: number;
  /** The camera is past the rim, among other universes: the core and sparks are not there. */
  readonly hidden?: boolean;
  /** Where Open goes. Defaults to the Explore tab. */
  readonly onExplore?: () => void;
}) {
  const router = useRouter();
  const [size, setSize] = useState<StageSize | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const clock = useClock(DRIFT_PERIOD_MS, !reducedMotion && !hidden && size !== null);
  const dustClock = useClock(SPECK_PERIOD_MS, stirring && !reducedMotion && !hidden && size !== null);
  const buttons = useRef<(ComponentRef<typeof Pressable> | null)[]>([]);
  const measure = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    if (width > 0 && height > 0)
      setSize((now) => (now?.width === width && now.height === height ? now : { width, height }));
  }, []);
  const homes = useMemo(() => (size === null ? [] : sparkHomes(size)), [size]);
  // The screen's own sheet came up over the sky: a spark's sheet goes, so the two never stack.
  const [quietBefore, setQuietBefore] = useState(quiet);
  if (quiet !== quietBefore) {
    setQuietBefore(quiet);
    if (quiet) setOpen(null);
  }
  const close = () => {
    const was = open;
    setOpen(null);
    // The keyboard goes back to the spark that opened the sheet.
    if (Platform.OS === 'web' && was !== null)
      requestAnimationFrame(() => (buttons.current[was] as unknown as HTMLElement | null)?.focus());
  };
  const explore = () => {
    setOpen(null);
    if (onExplore) onExplore();
    else router.navigate('/explore');
  };
  if (hidden) return null;
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} onLayout={measure} testID="universe-empty-sky">
      {size === null ? null : (
        <>
          {stirring ? <Stirring centre={coreCentre(size)} radius={coreRadius(size)} clock={dustClock} /> : null}
          <Core centre={coreCentre(size)} radius={coreRadius(size)} clock={clock} />
          {homes.slice(0, SPARK_COUNT).map((home, index) => (
            <Spark
              key={index}
              index={index}
              home={home}
              clock={clock}
              selected={open === index}
              onPress={() => {
                setOpen(index);
                onSparkOpen?.();
              }}
              buttonRef={(node) => {
                buttons.current[index] = node;
              }}
            />
          ))}
        </>
      )}
      <View pointerEvents="box-none" style={[styles.words, { paddingBottom: bottomInset }]}>
        {quiet && open === null ? null : open === null ? (
          <View pointerEvents="none" testID="universe-empty-words" style={styles.sentences}>
            <Text variant="heading" heading={2} color={space.label} align="center">
              {EMPTY_TITLE}
            </Text>
            <Text variant="bodyS" color={space.label2} align="center">
              {EMPTY_LINE}
            </Text>
            <Text variant="bodyS" color={space.label2} align="center">
              {EMPTY_NUDGE}
            </Text>
          </View>
        ) : (
          <SparkSheet onOpen={explore} onClose={close} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  picture: { position: 'absolute' },
  speck: { position: 'absolute' },
  sentences: { gap: spacing[2], alignItems: 'center' },
  target: { position: 'absolute' },
  words: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: layout.topControlsInset,
    gap: spacing[3],
  },
});
