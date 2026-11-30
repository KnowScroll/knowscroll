import { useId, useMemo, type ReactElement } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Path, Polygon, RadialGradient, Stop } from 'react-native-svg';
import { clamp, lerp, seededRandom, smooth, TAU } from '../../space/paint';
import { CORE_COLOURS, seamOpacity, seamPath } from '../../empty-sky/core-look';
import {
  birthCurve,
  burstDone,
  BURST_REACH,
  coreOpacity,
  coreShown,
  OPENS_AT,
  plateAt,
  plateHeat,
  SHARDS,
  sparkAt,
  type BirthCurve,
} from './birth-curve';

/** Out of reach of assistive technology: the burst is only a picture (the same three as the sleeping core's). */
const HIDDEN = {
  'aria-hidden': true,
  importantForAccessibility: 'no-hide-descendants',
  accessibilityElementsHidden: true,
} as const;

/** The cool halo of the sleeping core reaches this many radii out (`Core` in `empty-sky.tsx`); the warm glow and the flash reach further. */
const HALO_REACH = 2.6;
const WARM_REACH = 3.6;
const FLASH_REACH = 3;
/** The light shafts are fans of soft wedges from the middle out to about this many radii. */
const RAY_REACH = 3.4;
const RAY_COUNT = 12;

type Colour = readonly [number, number, number];
const parse = (hex: string): Colour => [
  Number.parseInt(hex.slice(1, 3), 16),
  Number.parseInt(hex.slice(3, 5), 16),
  Number.parseInt(hex.slice(5, 7), 16),
];
const SEAM = parse(CORE_COLOURS.seam);
const SEAM_HOT = parse(CORE_COLOURS.seamHot);
/**
 * The sleeping core draws its rim light as a second disc over the body; here it is folded into the body's last stops, so the
 * two look the same for one shape less. The body fades from `body` at 55 % to `dark` at 100 %; the rim (cool, 42 % at the
 * edge, none at 86 %) over that is these two colours.
 */
const BODY_AT_RIM = '#10161B';
const BODY_AT_EDGE = '#1E3744';
const WHITE_GOLD: Colour = [255, 244, 214];
const PLATE_EDGE: Colour = [143, 163, 173];
const PLATE_HOT = (heat: number): Colour => [255, 140 + 90 * heat, 60 + 70 * heat];
const mix = (from: Colour, to: Colour, amount: number): Colour => [
  lerp(from[0], to[0], amount),
  lerp(from[1], to[1], amount),
  lerp(from[2], to[2], amount),
];
const rgb = (colour: Colour): string =>
  `rgb(${String(Math.round(colour[0]))},${String(Math.round(colour[1]))},${String(Math.round(colour[2]))})`;
const fixed = (value: number): string => value.toFixed(1);

/** One fan of soft wedges: where each points and how wide, fixed by a seed so every device draws the same. */
interface Wedge {
  readonly angle: number;
  readonly half: number;
  readonly length: number;
}
function wedges(seed: string, half: readonly [number, number]): readonly Wedge[] {
  const random = seededRandom(seed);
  return Array.from({ length: RAY_COUNT }, (_, index) => ({
    angle: ((index + (random() - 0.5) * 0.7) / RAY_COUNT) * TAU,
    half: lerp(half[0], half[1], random()),
    length: RAY_REACH * (0.6 + 0.4 * random()),
  }));
}
const WIDE = wedges('core-rays-wide', [0.18, 0.3]);
const NARROW = wedges('core-rays-narrow', [0.05, 0.1]);

/** The fan as one path, each wedge a triangle from the middle, the whole fan turned by `turn`. The gradient fades it outwards. */
function fanPath(fan: readonly Wedge[], radius: number, turn: number): string {
  return fan
    .map((wedge) => {
      const out = wedge.length * radius;
      const a = wedge.angle + turn - wedge.half;
      const b = wedge.angle + turn + wedge.half;
      return `M0 0L${fixed(Math.cos(a) * out)} ${fixed(Math.sin(a) * out)}L${fixed(Math.cos(b) * out)} ${fixed(Math.sin(b) * out)}Z`;
    })
    .join('');
}

/** Everything that depends on the radius and not on the time: worked out once. */
function useBurstShape(radius: number) {
  return useMemo(() => {
    const faint = seamPath(radius, 0, 0.45);
    const lit = seamPath(radius, 0.45, 1.01);
    // A plate's corners as (x, y) at unit size, the prototype's flattening (y by 0.8) already applied.
    const corners = SHARDS.plates.map((plate) =>
      plate.corners.map(
        (corner) => [Math.cos(corner.angle) * corner.reach, Math.sin(corner.angle) * corner.reach * 0.8] as const,
      ),
    );
    return { faint, lit, all: faint + lit, corners };
  }, [radius]);
}

/** How lit the seams are over the gathering and the blaze, as the factors the drawing multiplies the sleeping core's by. */
function seamLook(curve: BirthCurve) {
  const colour = mix(mix(SEAM, SEAM_HOT, curve.gather * 0.7), WHITE_GOLD, curve.hot * 0.8);
  const lively = curve.gather + curve.hot * 1.5;
  return { colour: rgb(colour), lively };
}

/**
 * The birth of a star, drawn for birth time `t` (`birth-curve.ts`): the sleeping core gathering and drawing in, its seams
 * blazing and widening until the light shows through, the flash, soft shafts of light, the shell's plates flying out,
 * and the sparks. A picture only: no touch, hidden from assistive technology, laid over a canvas at `centre` by absolute
 * position. Nothing is drawn before t = 0 or once the last plate has faded (3.4 s after the shell opens).
 *
 * It is made to be re-rendered by its parent once a frame, so everything that does not depend on `t` is made once per
 * radius. The look approximates the prototype's WebGL core shader with soft fills and gradients only: the one stroked
 * thing is the core's own seams. The warm look at the end of the opening is a bright disc and a glow, not a hard edge.
 *
 * At t = 0 it is the sleeping core of `empty-sky.tsx` (same seams, colours and halo), so the birth can take over from it.
 */
export function CoreBurst({
  centre,
  radius,
  t,
  testID = 'universe-core-burst',
}: {
  readonly centre: { readonly x: number; readonly y: number };
  readonly radius: number;
  readonly t: number;
  readonly testID?: string;
}): ReactElement | null {
  const shape = useBurstShape(radius);
  const ids = useId().replace(/[^A-Za-z0-9]/g, '');
  if (t < 0 || burstDone(t) || radius <= 0) return null;
  const id = (name: string): string => `burst-${ids}-${name}`;
  const ref = (name: string): string => `url(#${id(name)})`;

  const curve = birthCurve(t);
  const side = radius * BURST_REACH * 2;
  const half = side / 2;
  const look = seamLook(curve);
  const warmth = clamp(Math.max(curve.gather * 0.35, curve.hot, curve.flash));
  const rays = curve.rays * (0.02 + 0.98 * curve.gather ** 3);
  const turn = t * 0.12;
  const open = curve.open;
  const cracks = smooth(0.1, 0.35, open);
  // Once the light disc is all but opaque the seams under it cannot be seen, and are not drawn.
  const floodlit = open * open * open;
  const seams = floodlit < 0.95;

  // Anything behind the core that the core still covers entirely is not drawn: it cannot be seen, and it costs a shape.
  const behindCore = coreShown(t) && coreOpacity(t) >= 1 ? radius * curve.scale : 0;
  const plateElements: { back: ReactElement[]; front: ReactElement[] } = { back: [], front: [] };
  SHARDS.plates.forEach((plate, index) => {
    const placed = plateAt(plate, radius, t);
    if (placed === null) return;
    if (plate.z <= 0 && Math.hypot(placed.dx, placed.dy) + placed.size * 1.2 < behindCore) return;
    const cos = Math.cos(placed.turn - placed.toward);
    const sin = Math.sin(placed.turn - placed.toward);
    const points = shape.corners[index]!.map(
      ([x, y]) => `${fixed((x * cos - y * sin) * placed.size)},${fixed((x * sin + y * cos) * placed.size)}`,
    ).join(' ');
    const element = (
      <Polygon
        key={`plate-${String(index)}`}
        points={points}
        transform={`translate(${fixed(half + placed.dx)} ${fixed(half + placed.dy)}) rotate(${fixed((placed.toward * 180) / Math.PI)})`}
        fill={ref('plate')}
        opacity={placed.opacity}
      />
    );
    (plate.z > 0 ? plateElements.front : plateElements.back).push(element);
  });
  const sparkElements: { back: ReactElement[]; front: ReactElement[] } = { back: [], front: [] };
  SHARDS.sparks.forEach((spark, index) => {
    const placed = sparkAt(spark, radius, t);
    if (placed === null) return;
    if (spark.z <= 0 && Math.hypot(placed.dx, placed.dy) + placed.size * 2.4 < behindCore) return;
    const element = (
      <Circle
        key={`spark-${String(index)}`}
        cx={half + placed.dx}
        cy={half + placed.dy}
        r={Math.max(1.6, placed.size * 2.4)}
        fill={ref('spark')}
        opacity={placed.opacity}
      />
    );
    (spark.z > 0 ? sparkElements.front : sparkElements.back).push(element);
  });

  // The plates' gradient runs from the side that faces the core (lit, and glowing with the shell's heat at first) to the far side.
  const glow = plateHeat(t - OPENS_AT);
  const edge = mix(PLATE_EDGE, PLATE_HOT(glow), glow);
  const showCore = coreShown(t) && coreOpacity(t) > 0.06;

  return (
    <View
      pointerEvents="none"
      {...HIDDEN}
      testID={testID}
      style={[styles.picture, { left: centre.x - half, top: centre.y - half, width: side, height: side }]}
    >
      <Svg width={side} height={side}>
        <Defs>
          <RadialGradient id={id('halo')} cx="50%" cy="50%" r="50%">
            <Stop
              offset={`${String(Math.round(100 / HALO_REACH))}%`}
              stopColor={CORE_COLOURS.halo}
              stopOpacity={0.16}
            />
            <Stop offset="100%" stopColor={CORE_COLOURS.halo} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={id('warm')} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#FF9A3C" stopOpacity={0.34} />
            <Stop offset="34%" stopColor="#FF8A2E" stopOpacity={0.15} />
            <Stop offset="100%" stopColor="#FF7A1F" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={id('body')} cx="50%" cy="50%" r="50%" fx="36%" fy="30%">
            <Stop offset="0%" stopColor={CORE_COLOURS.lit} />
            <Stop offset="55%" stopColor={CORE_COLOURS.body} />
            <Stop offset="86%" stopColor={BODY_AT_RIM} />
            <Stop offset="100%" stopColor={BODY_AT_EDGE} />
          </RadialGradient>
          <RadialGradient id={id('inner')} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#FFF6DC" />
            <Stop offset="50%" stopColor="#FFD58A" />
            <Stop offset="100%" stopColor="#FF9238" />
          </RadialGradient>
          <RadialGradient id={id('flash')} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#FFF6DC" stopOpacity={1} />
            <Stop offset="16%" stopColor="#FFEBB8" stopOpacity={0.85} />
            <Stop offset="40%" stopColor="#FFC070" stopOpacity={0.36} />
            <Stop offset="70%" stopColor="#FF9238" stopOpacity={0.1} />
            <Stop offset="100%" stopColor="#FF8A2E" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={id('ray')} gradientUnits="userSpaceOnUse" cx={0} cy={0} r={radius * RAY_REACH}>
            <Stop offset="0%" stopColor="#FFEBBE" stopOpacity={0.9} />
            <Stop offset="29%" stopColor="#FFE2A8" stopOpacity={0.7} />
            <Stop offset="55%" stopColor="#FFD08A" stopOpacity={0.24} />
            <Stop offset="100%" stopColor="#FFC070" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={id('spark')} cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#FFF4D2" stopOpacity={1} />
            <Stop offset="35%" stopColor="#FFC274" stopOpacity={0.75} />
            <Stop offset="100%" stopColor="#FFA040" stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id={id('plate')} x1="1" y1="0.5" x2="0" y2="0.5">
            <Stop offset="0%" stopColor={rgb(edge)} />
            <Stop offset={0.18 + 0.25 * (1 - glow)} stopColor="#59636B" />
            <Stop offset="100%" stopColor="#2A3238" />
          </LinearGradient>
          {/* The light shows through the seams only inside the sphere. */}
          <ClipPath id={id('sphere')}>
            <Circle r={radius} />
          </ClipPath>
        </Defs>

        <Circle cx={half} cy={half} r={radius * HALO_REACH} fill={ref('halo')} opacity={1 - warmth * 0.7} />
        <Circle cx={half} cy={half} r={radius * WARM_REACH} fill={ref('warm')} opacity={warmth} />
        {plateElements.back}
        {sparkElements.back}
        {rays > 0.005 ? (
          <G transform={`translate(${fixed(half)} ${fixed(half)})`}>
            <Path d={fanPath(WIDE, radius, turn)} fill={ref('ray')} opacity={clamp(0.018 * rays, 0, 0.06)} />
            <Path d={fanPath(NARROW, radius, turn * 1.4)} fill={ref('ray')} opacity={clamp(0.024 * rays, 0, 0.08)} />
          </G>
        ) : null}
        {showCore ? (
          <G
            transform={`translate(${fixed(half)} ${fixed(half)}) scale(${curve.scale.toFixed(4)})`}
            opacity={coreOpacity(t)}
          >
            <Circle r={radius} fill={ref('body')} />
            {/* The plates' grooves, as on the sleeping core. */}
            {open < 0.5 ? (
              <Path d={shape.all} stroke={CORE_COLOURS.groove} strokeWidth={1.6} strokeOpacity={0.7} fill="none" />
            ) : null}
            {seams ? (
              <G fill="none" strokeLinecap="round" strokeLinejoin="round" stroke={look.colour} clipPath={ref('sphere')}>
                <Path
                  d={shape.faint}
                  strokeWidth={1}
                  strokeOpacity={clamp(seamOpacity(0.15) * (1 + 1.5 * look.lively), 0, 0.9)}
                />
                <Path
                  d={shape.lit}
                  strokeWidth={3.2 * (1 + look.lively)}
                  strokeOpacity={clamp(0.09 + 0.2 * look.lively, 0, 0.7)}
                />
                <Path
                  d={shape.lit}
                  strokeWidth={1.2 + look.lively}
                  strokeOpacity={clamp(seamOpacity(0.85) + 0.25 * look.lively, 0, 1)}
                />
              </G>
            ) : null}
            {/* The shell opening: the seams widen and the light shows through, then the whole sphere is light. */}
            {cracks > 0.001 ? (
              <G clipPath={ref('sphere')}>
                {seams ? (
                  <>
                    <Path
                      d={shape.all}
                      fill="none"
                      stroke={CORE_COLOURS.seam}
                      strokeWidth={radius * 0.8 * open * open}
                      strokeOpacity={0.6 * cracks}
                    />
                    <Path
                      d={shape.all}
                      fill="none"
                      stroke={rgb(mix(SEAM_HOT, WHITE_GOLD, curve.hot))}
                      strokeWidth={radius * 0.5 * open * open}
                      strokeOpacity={0.95 * cracks}
                    />
                  </>
                ) : null}
                <Circle r={radius} fill={ref('inner')} opacity={floodlit} />
              </G>
            ) : null}
          </G>
        ) : null}
        {curve.flash > 0.002 ? (
          <Circle cx={half} cy={half} r={radius * FLASH_REACH} fill={ref('flash')} opacity={curve.flash} />
        ) : null}
        {plateElements.front}
        {sparkElements.front}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  picture: { position: 'absolute' },
});
