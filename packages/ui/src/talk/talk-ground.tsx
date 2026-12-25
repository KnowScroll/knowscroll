import { memo, useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useDisplay } from '../display/display';
import { useTalkTheme } from './talk-theme';

/** From this window width the ground has its wide form: more stars, and bigger clouds over the columns. */
const WIDE = 1024;

/**
 * Behind all of Talk (Talk v-3, D-503): plain stars on the black sky, or Daylight's morning sky with a soft sun and
 * clouds. It is the first child of a frame and fills it, and everything over it is transparent or glass, so the list,
 * the chat and the panel beside it stand on one picture. Decoration only.
 */
export const TalkGround = memo(function TalkGround({
  bare = false,
}: {
  /** The sky's colours alone, with no sun and no clouds: for a narrow strip, such as the navigation rail. */
  readonly bare?: boolean;
}) {
  const theme = useTalkTheme();
  const wide = useDisplay().width >= WIDE;
  return (
    <View
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.ground, { backgroundColor: theme.ground[1] }]}
      testID="talk-ground"
    >
      {theme.name === 'sky' ? (
        <Stars count={wide ? 300 : 110} />
      ) : (
        <Morning
          colours={theme.ground}
          clouds={bare ? [] : wide ? [...phoneClouds, ...wideClouds] : phoneClouds}
          sun={!bare}
          wide={wide}
        />
      )}
    </View>
  );
});

/** Numbers from 0 to 1 that look random and are the same every time, so the stars never move (mulberry32). */
function steadyNumbers(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Places are parts of the window, so a resize spreads the same stars and never leaves a bare edge. */
function Stars({ count }: { readonly count: number }) {
  const next = steadyNumbers(20);
  return (
    <Svg width="100%" height="100%">
      {Array.from({ length: count }, (_, index) => (
        <Circle
          key={index}
          cx={`${(next() * 100).toFixed(2)}%`}
          cy={`${(next() * 100).toFixed(2)}%`}
          r={(0.4 + next() * 0.9).toFixed(2)}
          fill="#FFE9A8"
          opacity={(0.18 + next() * 0.56).toFixed(2)}
        />
      ))}
    </Svg>
  );
}

/** Where a cloud floats, as parts of the window, how big it is against the biggest, and how faint. */
interface CloudPlace {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly opacity: number;
}

const phoneClouds: readonly CloudPlace[] = [
  { x: 20, y: 19, size: 1, opacity: 0.9 },
  { x: 80, y: 39, size: 0.85, opacity: 0.7 },
  { x: 26, y: 62, size: 0.75, opacity: 0.55 },
  { x: 84, y: 80, size: 0.9, opacity: 0.5 },
];
/** A wide window has room for two more, over the middle column. */
const wideClouds: readonly CloudPlace[] = [
  { x: 50, y: 12, size: 0.83, opacity: 0.7 },
  { x: 62, y: 70, size: 0.71, opacity: 0.5 },
];

/**
 * A cloud is three ellipses. Their edges are softened with a gradient and not a blur filter, which costs a phone nothing
 * to draw while a chat scrolls over it.
 */
function Cloud({ place, half, fill }: { readonly place: CloudPlace; readonly half: number; readonly fill: string }) {
  const across = half * place.size;
  return (
    <G opacity={place.opacity} testID="cloud">
      <Ellipse cx={`${String(place.x)}%`} cy={`${String(place.y)}%`} rx={across} ry={across * 0.44} fill={fill} />
      <Ellipse
        cx={`${String(place.x)}%`}
        cy={`${String(place.y)}%`}
        rx={across * 0.58}
        ry={across * 0.35}
        fill={fill}
        transform={`translate(${String(-across * 0.44)} ${String(across * 0.07)})`}
      />
      <Ellipse
        cx={`${String(place.x)}%`}
        cy={`${String(place.y)}%`}
        rx={across * 0.55}
        ry={across * 0.39}
        fill={fill}
        transform={`translate(${String(across * 0.1)} ${String(-across * 0.14)})`}
      />
    </G>
  );
}

function Morning({
  colours: [top, middle, bottom],
  clouds,
  sun,
  wide,
}: {
  readonly colours: readonly [string, string, string];
  readonly clouds: readonly CloudPlace[];
  readonly sun: boolean;
  readonly wide: boolean;
}) {
  // On the web a gradient's name is shared by the whole page, so each drawing has its own.
  const id = `morning-${useId().replace(/[^\w-]/g, '')}`;
  return (
    <Svg width="100%" height="100%">
      <Defs>
        <LinearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={top} />
          <Stop offset="0.38" stopColor={middle} />
          <Stop offset="1" stopColor={bottom} />
        </LinearGradient>
        <RadialGradient id={`${id}-sun`} cx="50%" cy="50%" r="50%">
          <Stop offset="0.36" stopColor="#FFE7A0" stopOpacity={0.85} />
          <Stop offset="0.52" stopColor="#FFE7A0" stopOpacity={0.7} />
          <Stop offset="0.66" stopColor="#FFE7A0" stopOpacity={0.4} />
          <Stop offset="0.82" stopColor="#FFE7A0" stopOpacity={0.12} />
          <Stop offset="1" stopColor="#FFE7A0" stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id={`${id}-cloud`} cx="50%" cy="50%" r="50%">
          <Stop offset="0.7" stopColor="#FFFFFF" stopOpacity={1} />
          <Stop offset="0.86" stopColor="#FFFFFF" stopOpacity={0.5} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill={`url(#${id}-sky)`} />
      {sun ? <Circle cx="86%" cy="4%" r={wide ? 277 : 175} fill={`url(#${id}-sun)`} testID="sun" /> : null}
      {clouds.map((place) => (
        <Cloud key={`${String(place.x)}`} place={place} half={wide ? 139 : 89} fill={`url(#${id}-cloud)`} />
      ))}
    </Svg>
  );
}

const styles = StyleSheet.create({ ground: { overflow: 'hidden' } });
